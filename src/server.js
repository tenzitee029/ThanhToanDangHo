const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDb, run, get, all } = require('./db');
const {
  calculateSplits,
  filterTrips,
  computeStatistics
} = require('./logic');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ==================== MEMBERS APIS ====================
// Lấy danh sách thành viên nhóm cố định
app.get('/api/members', async (req, res) => {
  try {
    const members = await all('SELECT * FROM members ORDER BY name ASC');
    res.json(members);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Thêm thành viên nhóm cố định
app.post('/api/members', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Tên thành viên không được để trống' });
    }
    const cleanName = name.trim();
    const existing = await get('SELECT id FROM members WHERE LOWER(name) = LOWER(?)', [cleanName]);
    if (existing) {
      return res.status(400).json({ error: `Thành viên "${cleanName}" đã tồn tại trong nhóm` });
    }
    const result = await run('INSERT INTO members (name) VALUES (?)', [cleanName]);
    res.json({ id: result.lastID, name: cleanName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Xóa thành viên nhóm cố định
app.delete('/api/members/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await run('DELETE FROM members WHERE id = ?', [id]);
    res.json({ success: true, message: 'Đã xóa thành viên khỏi nhóm' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== PREVIEW SPLIT API ====================
// Xem trước phân bổ chia tiền realtime mà không cần lưu
app.post('/api/preview-split', (req, res) => {
  try {
    const { total_amount, payer_name, participants, split_config } = req.body;
    const result = calculateSplits(total_amount, payer_name, participants || [], split_config);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==================== TRIPS & DEBTS APIS ====================
// Lấy danh sách chuyến đi kèm lọc và thông tin nợ
app.get('/api/trips', async (req, res) => {
  try {
    // 1. Lấy dữ liệu cơ bản từ database
    const trips = await all('SELECT * FROM trips ORDER BY date DESC, id DESC');
    const participants = await all('SELECT * FROM trip_participants');
    const debts = await all('SELECT * FROM debt_items');

    // 2. Gom dữ liệu trên code JS
    const tripMap = new Map();
    trips.forEach(trip => {
      let splitDetails = null;
      try {
        splitDetails = JSON.parse(trip.split_details_json);
      } catch (e) {
        splitDetails = null;
      }
      tripMap.set(trip.id, {
        ...trip,
        split_details: splitDetails,
        participants: [],
        debts: []
      });
    });

    participants.forEach(p => {
      if (tripMap.has(p.trip_id)) {
        tripMap.get(p.trip_id).participants.push(p);
      }
    });

    debts.forEach(d => {
      if (tripMap.has(d.trip_id)) {
        tripMap.get(d.trip_id).debts.push(d);
      }
    });

    const fullTrips = Array.from(tripMap.values());

    // 3. Thực hiện lọc trên code dựa vào các filter query parameters
    const filteredTrips = filterTrips(fullTrips, req.query);

    res.json(filteredTrips);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Thêm chuyến đi mới và phân bổ nợ
app.post('/api/trips', async (req, res) => {
  try {
    const {
      date,
      name,
      category,
      total_amount,
      payer_name,
      payer_is_guest,
      participants, // [{ name, isGuest }]
      split_config,
      notes
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tên chuyến đi' });
    }
    if (!date) {
      return res.status(400).json({ error: 'Vui lòng chọn ngày đi chơi' });
    }
    const amount = Number(total_amount);
    if (isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Tổng số tiền phải lớn hơn 0' });
    }
    if (!payer_name) {
      return res.status(400).json({ error: 'Vui lòng chọn người trả tiền (chủ nợ)' });
    }
    if (!participants || participants.length === 0) {
      return res.status(400).json({ error: 'Vui lòng chọn ít nhất một người tham gia' });
    }

    // Tính toán phân bổ nợ bằng engine xử lý trên code
    const splitResult = calculateSplits(amount, payer_name, participants, split_config);

    if (!splitResult.isValid) {
      return res.status(400).json({
        error: `Số tiền phân chia (${splitResult.totalAllocated.toLocaleString('vi-VN')} đ) không khớp với tổng tiền (${amount.toLocaleString('vi-VN')} đ). Chênh lệch: ${splitResult.difference.toLocaleString('vi-VN')} đ`,
        splitResult
      });
    }

    // 1. Lưu trip
    const tripInsert = await run(`
      INSERT INTO trips (date, name, category, total_amount, payer_name, payer_is_guest, split_mode, split_details_json, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      date,
      name.trim(),
      category || 'Ăn uống',
      amount,
      payer_name,
      payer_is_guest ? 1 : 0,
      split_config?.mode || 'equal_all',
      JSON.stringify(split_config || {}),
      notes || ''
    ]);

    const tripId = tripInsert.lastID;

    // 2. Lưu danh sách người tham gia (chỉ lưu cho chuyến đi này, người ngoài không lưu vào bảng members)
    for (const p of participants) {
      await run(`
        INSERT INTO trip_participants (trip_id, name, is_guest)
        VALUES (?, ?, ?)
      `, [tripId, p.name, p.isGuest ? 1 : 0]);
    }

    // 3. Lưu danh sách nợ
    for (const debt of splitResult.debtItems) {
      await run(`
        INSERT INTO debt_items (trip_id, debtor_name, debtor_is_guest, creditor_name, creditor_is_guest, amount, is_paid, paid_at, notes)
        VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)
      `, [
        tripId,
        debt.debtor_name,
        debt.debtor_is_guest,
        debt.creditor_name,
        debt.creditor_is_guest,
        debt.amount,
        notes || ''
      ]);
    }

    // Lấy lại trip đầy đủ
    const newTrip = await get('SELECT * FROM trips WHERE id = ?', [tripId]);
    const tripParticipants = await all('SELECT * FROM trip_participants WHERE trip_id = ?', [tripId]);
    const tripDebts = await all('SELECT * FROM debt_items WHERE trip_id = ?', [tripId]);

    res.json({
      success: true,
      trip: {
        ...newTrip,
        split_details: split_config,
        participants: tripParticipants,
        debts: tripDebts
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Chuyển đổi trạng thái đã trả / chưa trả của một khoản nợ
app.put('/api/debts/:id/toggle-paid', async (req, res) => {
  try {
    const { id } = req.params;
    const debt = await get('SELECT * FROM debt_items WHERE id = ?', [id]);
    if (!debt) {
      return res.status(404).json({ error: 'Không tìm thấy khoản nợ' });
    }

    const newStatus = debt.is_paid === 1 ? 0 : 1;
    const paidAt = newStatus === 1 ? new Date().toISOString() : null;

    await run('UPDATE debt_items SET is_paid = ?, paid_at = ? WHERE id = ?', [newStatus, paidAt, id]);

    res.json({
      success: true,
      id: Number(id),
      is_paid: newStatus,
      paid_at: paidAt
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Đánh dấu tất cả người trong một chuyến đi đã trả nợ
app.put('/api/trips/:id/mark-all-paid', async (req, res) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();
    await run('UPDATE debt_items SET is_paid = 1, paid_at = ? WHERE trip_id = ?', [now, id]);
    const updatedDebts = await all('SELECT * FROM debt_items WHERE trip_id = ?', [id]);
    res.json({ success: true, debts: updatedDebts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Xóa chuyến đi
app.delete('/api/trips/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await run('DELETE FROM trips WHERE id = ?', [id]);
    await run('DELETE FROM trip_participants WHERE trip_id = ?', [id]);
    await run('DELETE FROM debt_items WHERE trip_id = ?', [id]);
    res.json({ success: true, message: 'Đã xóa chuyến đi thành công' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== STATISTICS API ====================
// Thống kê tổng hợp & nợ bù trừ
app.get('/api/statistics', async (req, res) => {
  try {
    const trips = await all('SELECT * FROM trips');
    const participants = await all('SELECT * FROM trip_participants');
    const debts = await all('SELECT * FROM debt_items');
    const members = await all('SELECT * FROM members');

    // Ghép dữ liệu cho trips
    const tripMap = new Map();
    trips.forEach(t => {
      tripMap.set(t.id, { ...t, participants: [], debts: [] });
    });
    participants.forEach(p => {
      if (tripMap.has(p.trip_id)) tripMap.get(p.trip_id).participants.push(p);
    });
    debts.forEach(d => {
      if (tripMap.has(d.trip_id)) tripMap.get(d.trip_id).debts.push(d);
    });

    const fullTrips = Array.from(tripMap.values());
    const stats = computeStatistics(fullTrips, debts, members);

    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Khởi chạy server
async function startServer() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(` Quản lý Nợ Nhóm đang chạy tại: http://localhost:${PORT}`);
    console.log(`=======================================================`);
  });
}

startServer();
