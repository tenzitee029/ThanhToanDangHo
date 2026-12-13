/**
 * LOGIC TÍNH TOÁN & CHIA TIỀN CHO QUẢN LÝ NỢ NHÓM
 * Toàn bộ xử lý phức tạp được tính toán trực tiếp trên code JavaScript
 */

/**
 * Phân chia số tiền có xử lý làm tròn tránh lệch 1-2 đồng
 * @param {number} total 
 * @param {number} count 
 * @returns {number[]}
 */
function distributeEvenly(total, count) {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  let remainder = total - (base * count);
  const result = [];
  for (let i = 0; i < count; i++) {
    let share = base;
    if (remainder > 0) {
      share += 1;
      remainder--;
    }
    result.push(share);
  }
  return result;
}

/**
 * Tính toán số tiền mỗi người phải chịu theo các hình thức chia tiền
 * @param {number} totalAmount - Tổng số tiền chuyến đi
 * @param {string} payerName - Tên người đứng ra trả tiền (chủ nợ)
 * @param {Array<{name: string, isGuest: boolean}>} participants - Danh sách người tham gia
 * @param {Object} splitConfig - Cấu hình cách chia
 * @returns {{ userShares: Object.<string, number>, debtItems: Array, totalAllocated: number, difference: number }}
 */
function calculateSplits(totalAmount, payerName, participants, splitConfig) {
  totalAmount = Number(totalAmount) || 0;
  const participantMap = new Map();
  participants.forEach(p => {
    participantMap.set(p.name, Boolean(p.isGuest));
  });

  const participantNames = participants.map(p => p.name);
  const userShares = {};
  participantNames.forEach(name => {
    userShares[name] = 0;
  });

  const mode = splitConfig?.mode || 'equal_all';

  if (mode === 'equal_all') {
    // 1. Chia đều cho tất cả người tham gia
    const count = participantNames.length;
    if (count > 0) {
      const shares = distributeEvenly(totalAmount, count);
      participantNames.forEach((name, idx) => {
        userShares[name] = shares[idx];
      });
    }
  } else if (mode === 'equal_selected') {
    // 2. Chia đều cho những người được chọn
    const selected = (splitConfig.selectedNames || []).filter(name => participantMap.has(name));
    if (selected.length > 0) {
      const shares = distributeEvenly(totalAmount, selected.length);
      selected.forEach((name, idx) => {
        userShares[name] = shares[idx];
      });
    }
  } else if (mode === 'custom_amounts') {
    // 3. Nhập tiền riêng từng người
    const amounts = splitConfig.amounts || {};
    participantNames.forEach(name => {
      userShares[name] = Number(amounts[name]) || 0;
    });
  } else if (mode === 'multi_rule') {
    // 4. Chia nhiều hình thức kết hợp (Multi-rule / Nhiều cụm)
    // Ví dụ: Người 1 50K rồi thêm cụm 3 Người 60k và có thể thêm tiếp nếu còn
    const rules = Array.isArray(splitConfig.rules) ? splitConfig.rules : [];
    
    // Bước 1: Tính các rules có số tiền cố định (single hoặc group_fixed)
    rules.forEach(rule => {
      if (rule.type === 'single') {
        const name = rule.name;
        const amt = Number(rule.amount) || 0;
        if (participantMap.has(name)) {
          userShares[name] = (userShares[name] || 0) + amt;
        }
      } else if (rule.type === 'group_equal') {
        const names = (rule.names || []).filter(n => participantMap.has(n));
        const groupTotal = Number(rule.totalAmount) || 0;
        if (names.length > 0) {
          const shares = distributeEvenly(groupTotal, names.length);
          names.forEach((n, idx) => {
            userShares[n] = (userShares[n] || 0) + shares[idx];
          });
        }
      }
    });

    // Bước 2: Xử lý rule 'remainder_equal' (nếu có - chia số tiền còn lại)
    const remainderRule = rules.find(r => r.type === 'remainder_equal');
    if (remainderRule) {
      const allocatedSoFar = Object.values(userShares).reduce((a, b) => a + b, 0);
      const remainingAmount = totalAmount - allocatedSoFar;
      const targetNames = (remainderRule.names && remainderRule.names.length > 0)
        ? remainderRule.names.filter(n => participantMap.has(n))
        : participantNames;

      if (remainingAmount > 0 && targetNames.length > 0) {
        const shares = distributeEvenly(remainingAmount, targetNames.length);
        targetNames.forEach((n, idx) => {
          userShares[n] = (userShares[n] || 0) + shares[idx];
        });
      }
    }
  }

  // Tổng số tiền đã phân bổ
  const totalAllocated = Object.values(userShares).reduce((sum, val) => sum + val, 0);
  const difference = totalAmount - totalAllocated;

  // Tạo danh sách nợ (debtItems)
  // Ai có share > 0 và không phải là người trả (payerName) thì sẽ nợ payerName
  const debtItems = [];
  const isPayerGuest = Boolean(participantMap.get(payerName));

  participantNames.forEach(name => {
    const share = userShares[name] || 0;
    if (name !== payerName && share > 0) {
      debtItems.push({
        debtor_name: name,
        debtor_is_guest: participantMap.get(name) ? 1 : 0,
        creditor_name: payerName,
        creditor_is_guest: isPayerGuest ? 1 : 0,
        amount: share,
        is_paid: 0,
        paid_at: null
      });
    }
  });

  return {
    userShares,
    debtItems,
    totalAllocated,
    difference,
    isValid: Math.abs(difference) <= 5 // chấp nhận sai số làm tròn tối đa 5 đồng
  };
}

/**
 * Lọc chuyến đi và danh sách nợ dựa vào các tiêu chí lọc
 */
function filterTrips(trips, filters = {}) {
  const {
    fromDate,
    toDate,
    category,
    person,
    status,
    search
  } = filters;

  return trips.filter(trip => {
    // 1. Lọc theo khoảng ngày
    if (fromDate && trip.date < fromDate) return false;
    if (toDate && trip.date > toDate) return false;

    // 2. Lọc theo phân loại
    if (category && category !== 'all' && trip.category !== category) return false;

    // 3. Lọc theo tìm kiếm tên chuyến đi
    if (search && search.trim() !== '') {
      const q = search.toLowerCase().trim();
      const matchName = trip.name.toLowerCase().includes(q);
      const matchPayer = trip.payer_name.toLowerCase().includes(q);
      if (!matchName && !matchPayer) return false;
    }

    // 4. Lọc theo người (người trả HOẶC người tham gia/nợ)
    if (person && person !== 'all') {
      const isPayer = trip.payer_name === person;
      const isParticipant = (trip.participants || []).some(p => p.name === person);
      const isDebtor = (trip.debts || []).some(d => d.debtor_name === person);
      if (!isPayer && !isParticipant && !isDebtor) return false;
    }

    // 5. Lọc theo trạng thái nợ (all / unpaid / paid)
    if (status && status !== 'all') {
      const debts = trip.debts || [];
      if (debts.length === 0) return true; // không có ai nợ
      const allPaid = debts.every(d => d.is_paid === 1);
      if (status === 'paid' && !allPaid) return false;
      if (status === 'unpaid' && allPaid) return false;
    }

    return true;
  });
}

/**
 * Tính toán nợ bù trừ (Net Debt & Simplified Settlement)
 * Xử lý: A nợ B x đồng, B nợ A y đồng => Bù trừ trực tiếp.
 * Đồng thời tính thuật toán rút gọn nợ thông minh (Ai chỉ cần chuyển tiền cho ai ít lượt nhất).
 */
function calculateNetDebtsAndSettlement(allDebtItems) {
  // Chỉ xét các khoản nợ chưa thanh toán (is_paid === 0)
  const unpaidDebts = allDebtItems.filter(d => d.is_paid === 0);

  // 1. Tính toán ma trận nợ từng cặp (Pairwise Net Debt)
  // key: "debtor -> creditor"
  const pairBalances = {}; // { "Nam -> Tuấn": amount }
  unpaidDebts.forEach(debt => {
    const { debtor_name, creditor_name, amount } = debt;
    if (debtor_name === creditor_name) return;

    const key = `${debtor_name}:::${creditor_name}`;
    const reverseKey = `${creditor_name}:::${debtor_name}`;

    if (pairBalances[reverseKey]) {
      if (pairBalances[reverseKey] >= amount) {
        pairBalances[reverseKey] -= amount;
      } else {
        const remaining = amount - pairBalances[reverseKey];
        delete pairBalances[reverseKey];
        pairBalances[key] = (pairBalances[key] || 0) + remaining;
      }
    } else {
      pairBalances[key] = (pairBalances[key] || 0) + amount;
    }
  });

  const directPairDebts = [];
  Object.entries(pairBalances).forEach(([key, amount]) => {
    if (amount > 0) {
      const [debtor, creditor] = key.split(':::');
      directPairDebts.push({
        debtor,
        creditor,
        amount: Math.round(amount)
      });
    }
  });

  // 2. Tính số dư ròng của từng người (Net Balance)
  // balance > 0: là người cho vay ròng (cần nhận tiền về)
  // balance < 0: là người vay ròng (cần trả tiền đi)
  const netBalances = {};
  unpaidDebts.forEach(d => {
    netBalances[d.creditor_name] = (netBalances[d.creditor_name] || 0) + d.amount;
    netBalances[d.debtor_name] = (netBalances[d.debtor_name] || 0) - d.amount;
  });

  // 3. Thuật toán rút gọn thanh toán tối ưu (Greedy Debt Settlement)
  // Giúp giải quyết toàn bộ nợ nhóm với số lượt chuyển khoản ít nhất
  const creditors = []; // những người cần nhận tiền (+)
  const debtors = [];   // những người cần trả tiền (-)

  Object.entries(netBalances).forEach(([name, balance]) => {
    const rounded = Math.round(balance);
    if (rounded > 0) {
      creditors.push({ name, amount: rounded });
    } else if (rounded < 0) {
      debtors.push({ name, amount: -rounded }); // đổi thành số dương để xử lý
    }
  });

  // Sắp xếp giảm dần theo số tiền để bù trừ tối ưu
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const simplifiedPayments = [];
  let i = 0; // debtor index
  let j = 0; // creditor index

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settledAmount = Math.min(debtor.amount, creditor.amount);

    if (settledAmount > 0) {
      simplifiedPayments.push({
        from: debtor.name,
        to: creditor.name,
        amount: settledAmount
      });
    }

    debtor.amount -= settledAmount;
    creditor.amount -= settledAmount;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return {
    directPairDebts,
    netBalances,
    simplifiedPayments
  };
}

/**
 * Tính toán số liệu thống kê tổng quan và biểu đồ
 */
function computeStatistics(allTrips, allDebtItems, members) {
  let totalSpending = 0;
  let totalUnpaidDebt = 0;
  let totalPaidDebt = 0;

  allTrips.forEach(t => {
    totalSpending += Number(t.total_amount) || 0;
  });

  allDebtItems.forEach(d => {
    if (d.is_paid === 1) {
      totalPaidDebt += Number(d.amount) || 0;
    } else {
      totalUnpaidDebt += Number(d.amount) || 0;
    }
  });

  // Thống kê theo phân loại (Category Stats)
  const categoryMap = {};
  allTrips.forEach(t => {
    const cat = t.category || 'Khác';
    categoryMap[cat] = (categoryMap[cat] || 0) + (Number(t.total_amount) || 0);
  });

  const categoryStats = Object.entries(categoryMap).map(([category, amount]) => ({
    category,
    amount,
    percentage: totalSpending > 0 ? Math.round((amount / totalSpending) * 100) : 0
  })).sort((a, b) => b.amount - a.amount);

  // Thống kê theo từng thành viên
  const memberNames = new Set(members.map(m => m.name));
  allTrips.forEach(t => {
    memberNames.add(t.payer_name);
    (t.participants || []).forEach(p => memberNames.add(p.name));
  });

  const memberStats = {};
  memberNames.forEach(name => {
    memberStats[name] = {
      name,
      totalPaidForOthers: 0, // Tổng tiền đã trả trước hộ người khác
      totalOwedToOthers: 0,  // Tổng nợ phát sinh
      unpaidDebt: 0,         // Nợ hiện tại chưa trả
      uncollectedDebt: 0     // Tiền người khác còn nợ mình chưa trả
    };
  });

  allDebtItems.forEach(d => {
    const amt = Number(d.amount) || 0;
    if (memberStats[d.debtor_name]) {
      memberStats[d.debtor_name].totalOwedToOthers += amt;
      if (d.is_paid === 0) {
        memberStats[d.debtor_name].unpaidDebt += amt;
      }
    }

    if (memberStats[d.creditor_name]) {
      memberStats[d.creditor_name].totalPaidForOthers += amt;
      if (d.is_paid === 0) {
        memberStats[d.creditor_name].uncollectedDebt += amt;
      }
    }
  });

  const settlement = calculateNetDebtsAndSettlement(allDebtItems);

  return {
    totalSpending,
    totalTrips: allTrips.length,
    totalUnpaidDebt,
    totalPaidDebt,
    paymentRate: (totalPaidDebt + totalUnpaidDebt) > 0
      ? Math.round((totalPaidDebt / (totalPaidDebt + totalUnpaidDebt)) * 100)
      : 100,
    categoryStats,
    memberStats: Object.values(memberStats).sort((a, b) => b.unpaidDebt - a.unpaidDebt),
    directPairDebts: settlement.directPairDebts,
    simplifiedPayments: settlement.simplifiedPayments,
    netBalances: settlement.netBalances
  };
}

module.exports = {
  distributeEvenly,
  calculateSplits,
  filterTrips,
  calculateNetDebtsAndSettlement,
  computeStatistics
};
