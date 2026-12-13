// ==================== GLOBAL STATE ====================
let members = [];
let allTrips = [];
let currentGuests = []; // Người ngoài chỉ tồn tại trong modal tạo chuyến đi hiện tại
let currentSplitMode = 'equal_all';
let multiRules = []; // Danh sách cụm chia tiền cho chế độ multi_rule
let categoryChartInstance = null;
let filterTimeout = null;

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', async () => {
  await loadMembers();
  await loadTrips();
  await loadStatistics();

  // Set default date for new trip modal to today
  const today = new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('trip-date');
  if (dateInput) dateInput.value = today;
});

// ==================== UTILITIES ====================
function formatVND(amount) {
  const num = Math.round(Number(amount) || 0);
  return num.toLocaleString('vi-VN') + ' đ';
}

function parseVND(str) {
  if (typeof str === 'number') return str;
  return Number(String(str).replace(/[^\d]/g, '')) || 0;
}

function formatDateVN(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const bgClass = type === 'error'
    ? 'bg-rose-600 text-white'
    : type === 'warning'
      ? 'bg-amber-500 text-white'
      : 'bg-emerald-600 text-white';
  const icon = type === 'error'
    ? 'fa-circle-exclamation'
    : type === 'warning'
      ? 'fa-triangle-exclamation'
      : 'fa-circle-check';

  toast.className = `toast-item pointer-events-auto flex items-center space-x-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold ${bgClass}`;
  toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

// ==================== TAB NAVIGATION ====================
function switchTab(tabName) {
  document.querySelectorAll('.tab-pane').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.nav-tab').forEach(el => {
    el.classList.remove('active');
    el.classList.add('text-slate-600');
  });

  const targetPane = document.getElementById(`tab-content-${tabName}`);
  const targetBtn = document.getElementById(`tab-btn-${tabName}`);
  if (targetPane) targetPane.classList.remove('hidden');
  if (targetBtn) {
    targetBtn.classList.add('active');
    targetBtn.classList.remove('text-slate-600');
  }

  if (tabName === 'stats') {
    loadStatistics();
  } else if (tabName === 'members') {
    renderMembersTab();
  }
}

// ==================== MEMBERS MANAGEMENT ====================
async function loadMembers() {
  try {
    const res = await fetch('/api/members');
    members = await res.json();
    populatePersonFilter();
    renderMembersTab();
  } catch (err) {
    showToast('Lỗi tải danh sách thành viên', 'error');
  }
}

function populatePersonFilter() {
  const select = document.getElementById('filter-person');
  if (!select) return;
  const currentVal = select.value;
  select.innerHTML = '<option value="all">Tất cả người</option>';

  const names = new Set(members.map(m => m.name));
  allTrips.forEach(t => {
    if (t.payer_name) names.add(t.payer_name);
    (t.participants || []).forEach(p => names.add(p.name));
  });

  Array.from(names).sort().forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    select.appendChild(opt);
  });

  if (Array.from(names).includes(currentVal)) {
    select.value = currentVal;
  }
}

function renderMembersTab() {
  const container = document.getElementById('members-list-container');
  if (!container) return;

  if (members.length === 0) {
    container.innerHTML = '<p class="text-sm text-slate-400 py-4 text-center">Chưa có thành viên nào trong nhóm.</p>';
    return;
  }

  container.innerHTML = members.map(m => `
    <div class="flex items-center justify-between py-3 px-2 hover:bg-slate-50 rounded-xl transition">
      <div class="flex items-center space-x-3">
        <div class="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center">
          ${escapeHtml(m.name.charAt(0).toUpperCase())}
        </div>
        <span class="font-semibold text-slate-800 text-sm">${escapeHtml(m.name)}</span>
      </div>
      <button onclick="handleDeleteMember(${m.id}, '${escapeHtml(m.name)}')" class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition">
        <i class="fa-regular fa-trash-can mr-1"></i> Xóa
      </button>
    </div>
  `).join('');
}

async function handleAddMember(e) {
  e.preventDefault();
  const input = document.getElementById('input-new-member-name');
  const name = input.value.trim();
  if (!name) return;

  try {
    const res = await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Không thể thêm thành viên', 'error');
      return;
    }
    input.value = '';
    showToast(`Đã thêm "${name}" vào nhóm`);
    await loadMembers();
  } catch (err) {
    showToast('Lỗi kết nối server', 'error');
  }
}

async function handleDeleteMember(id, name) {
  if (!confirm(`Bạn có chắc muốn xóa "${name}" khỏi danh sách thành viên cố định?`)) return;
  try {
    const res = await fetch(`/api/members/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Đã xóa "${name}" khỏi nhóm`);
      await loadMembers();
    }
  } catch (err) {
    showToast('Lỗi khi xóa thành viên', 'error');
  }
}

// ==================== TRIPS & FILTERS ====================
function debounceFilter() {
  clearTimeout(filterTimeout);
  filterTimeout = setTimeout(() => applyFilters(), 250);
}

function toggleDateFilter() {
  const sec = document.getElementById('date-filter-section');
  sec.classList.toggle('hidden');
}

function setFilterQuickDate(preset) {
  const now = new Date();
  const toStr = now.toISOString().split('T')[0];
  let fromDate = new Date();

  if (preset === 'this-month') {
    fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (preset === 'last-30') {
    fromDate.setDate(now.getDate() - 30);
  } else if (preset === 'this-year') {
    fromDate = new Date(now.getFullYear(), 0, 1);
  }

  document.getElementById('filter-from-date').value = fromDate.toISOString().split('T')[0];
  document.getElementById('filter-to-date').value = toStr;
  applyFilters();
}

function resetFilters() {
  document.getElementById('filter-search').value = '';
  document.getElementById('filter-category').value = 'all';
  document.getElementById('filter-person').value = 'all';
  document.getElementById('filter-status').value = 'all';
  document.getElementById('filter-from-date').value = '';
  document.getElementById('filter-to-date').value = '';
  applyFilters();
}

async function applyFilters() {
  await loadTrips();
}

async function loadTrips() {
  const params = new URLSearchParams();
  const search = document.getElementById('filter-search')?.value || '';
  const category = document.getElementById('filter-category')?.value || 'all';
  const person = document.getElementById('filter-person')?.value || 'all';
  const status = document.getElementById('filter-status')?.value || 'all';
  const fromDate = document.getElementById('filter-from-date')?.value || '';
  const toDate = document.getElementById('filter-to-date')?.value || '';

  if (search) params.set('search', search);
  if (category !== 'all') params.set('category', category);
  if (person !== 'all') params.set('person', person);
  if (status !== 'all') params.set('status', status);
  if (fromDate) params.set('fromDate', fromDate);
  if (toDate) params.set('toDate', toDate);

  try {
    const res = await fetch(`/api/trips?${params.toString()}`);
    const trips = await res.json();
    allTrips = trips;
    populatePersonFilter();
    renderTrips(trips);
  } catch (err) {
    showToast('Lỗi tải danh sách chuyến đi', 'error');
  }
}

function renderTrips(trips) {
  const container = document.getElementById('trips-container');
  const emptyState = document.getElementById('empty-state');

  if (!trips || trips.length === 0) {
    container.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  container.innerHTML = trips.map(trip => {
    const debts = trip.debts || [];
    const unpaidCount = debts.filter(d => d.is_paid === 0).length;
    const allPaid = debts.length === 0 || unpaidCount === 0;

    const statusBadge = allPaid
      ? '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">✅ Đã trả hết</span>'
      : `<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">⏳ Còn ${unpaidCount} người chưa trả</span>`;

    const participantsHtml = (trip.participants || []).map(p => {
      const guestTag = p.is_guest ? '<span class="text-[10px] ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Khách</span>' : '';
      return `<span class="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">${escapeHtml(p.name)}${guestTag}</span>`;
    }).join('');

    const debtsHtml = debts.length === 0
      ? '<p class="text-xs text-slate-400 italic">Không có khoản nợ nào phát sinh.</p>'
      : debts.map(d => {
          const isChecked = d.is_paid === 1 ? 'checked' : '';
          const rowClass = d.is_paid === 1 ? 'bg-emerald-50/40 text-slate-400 line-through' : 'bg-white text-slate-800';
          const guestBadge = d.debtor_is_guest ? '<span class="text-[10px] ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 no-underline inline-block">Khách</span>' : '';
          return `
            <div class="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 ${rowClass} transition">
              <label class="flex items-center space-x-3 cursor-pointer flex-1">
                <input type="checkbox" class="debt-checkbox" ${isChecked} onchange="toggleDebtPaid(${d.id})">
                <div class="text-xs sm:text-sm">
                  <span class="font-bold">${escapeHtml(d.debtor_name)}</span>${guestBadge}
                  <span class="text-slate-400 mx-1">nợ</span>
                  <span class="font-semibold text-indigo-700">${escapeHtml(d.creditor_name)}</span>
                </div>
              </label>
              <span class="font-bold text-xs sm:text-sm ${d.is_paid === 1 ? 'text-emerald-600' : 'text-rose-600'}">${formatVND(d.amount)}</span>
            </div>
          `;
        }).join('');

    return `
      <div class="trip-card bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4 animate-fadeIn">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700">${escapeHtml(trip.category)}</span>
              <span class="text-xs text-slate-500"><i class="fa-regular fa-calendar mr-1"></i>${formatDateVN(trip.date)}</span>
              ${statusBadge}
            </div>
            <h3 class="text-lg font-bold text-slate-800">${escapeHtml(trip.name)}</h3>
            <p class="text-xs text-slate-500">
              Chủ nợ (người trả trước): <strong class="text-indigo-700">${escapeHtml(trip.payer_name)}</strong>
              ${trip.notes ? ` • <span class="italic">${escapeHtml(trip.notes)}</span>` : ''}
            </p>
          </div>

          <div class="flex sm:flex-col items-center sm:items-end justify-between gap-2">
            <div class="text-right">
              <p class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Tổng chi</p>
              <p class="text-xl font-extrabold text-indigo-700">${formatVND(trip.total_amount)}</p>
            </div>
            <div class="flex items-center space-x-1.5">
              ${!allPaid ? `
                <button onclick="markAllPaid(${trip.id})" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition" title="Đánh dấu tất cả đã trả">
                  <i class="fa-solid fa-check-double mr-1"></i>Trả hết
                </button>
              ` : ''}
              <button onclick="deleteTrip(${trip.id}, '${escapeHtml(trip.name)}')" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition" title="Xóa chuyến đi">
                <i class="fa-regular fa-trash-can"></i>
              </button>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5 pt-1">
          <span class="text-xs text-slate-400 mr-1 self-center">Tham gia:</span>
          ${participantsHtml}
        </div>

        <div class="pt-3 border-t border-slate-100 space-y-2">
          <p class="text-xs font-bold text-slate-500 uppercase tracking-wider">Danh sách nợ (Tick để xác nhận đã trả)</p>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
            ${debtsHtml}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function toggleDebtPaid(debtId) {
  try {
    const res = await fetch(`/api/debts/${debtId}/toggle-paid`, { method: 'PUT' });
    if (res.ok) {
      await loadTrips();
      await loadStatistics();
    }
  } catch (err) {
    showToast('Lỗi cập nhật trạng thái nợ', 'error');
  }
}

async function markAllPaid(tripId) {
  try {
    const res = await fetch(`/api/trips/${tripId}/mark-all-paid`, { method: 'PUT' });
    if (res.ok) {
      showToast('Đã đánh dấu tất cả là đã trả nợ');
      await loadTrips();
      await loadStatistics();
    }
  } catch (err) {
    showToast('Lỗi cập nhật trạng thái', 'error');
  }
}

async function deleteTrip(tripId, tripName) {
  if (!confirm(`Bạn có chắc muốn xóa chuyến đi "${tripName}" và toàn bộ khoản nợ liên quan?`)) return;
  try {
    const res = await fetch(`/api/trips/${tripId}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Đã xóa chuyến đi');
      await loadTrips();
      await loadStatistics();
    }
  } catch (err) {
    showToast('Lỗi khi xóa chuyến đi', 'error');
  }
}

// ==================== NEW TRIP MODAL & SPLIT LOGIC ====================
function openNewTripModal() {
  currentGuests = [];
  multiRules = [];
  currentSplitMode = 'equal_all';

  document.getElementById('form-new-trip').reset();
  document.getElementById('trip-date').value = new Date().toISOString().split('T')[0];
  document.getElementById('trip-amount-words').textContent = '';
  document.getElementById('guest-input-box').classList.add('hidden');

  renderModalParticipantsAndPayer();
  setSplitMode('equal_all');
  document.getElementById('modal-new-trip').classList.remove('hidden');
}

function closeNewTripModal() {
  document.getElementById('modal-new-trip').classList.add('hidden');
}

function handleAmountInput(input) {
  const raw = parseVND(input.value);
  if (raw > 0) {
    input.value = raw.toLocaleString('vi-VN');
    document.getElementById('trip-amount-words').textContent = `${raw.toLocaleString('vi-VN')} đồng`;
  } else {
    input.value = '';
    document.getElementById('trip-amount-words').textContent = '';
  }
  updatePreview();
}

function getAllAvailablePeopleInModal() {
  const list = members.map(m => ({ name: m.name, isGuest: false }));
  currentGuests.forEach(g => list.push({ name: g, isGuest: true }));
  return list;
}

function getSelectedParticipantsInModal() {
  const checkboxes = document.querySelectorAll('.modal-participant-cb:checked');
  return Array.from(checkboxes).map(cb => ({
    name: cb.value,
    isGuest: cb.dataset.guest === 'true'
  }));
}

function renderModalParticipantsAndPayer() {
  const allPeople = getAllAvailablePeopleInModal();
  const prevSelected = new Set(
    Array.from(document.querySelectorAll('.modal-participant-cb:checked')).map(cb => cb.value)
  );
  const isFirstRender = document.querySelectorAll('.modal-participant-cb').length === 0;

  const cbContainer = document.getElementById('trip-participants-checkboxes');
  cbContainer.innerHTML = allPeople.map(p => {
    const checked = isFirstRender ? true : (prevSelected.has(p.name) || p.isGuest);
    const guestBadge = p.isGuest ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">Khách</span>' : '';
    return `
      <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl border ${p.isGuest ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'} cursor-pointer text-xs font-semibold text-slate-700 hover:border-indigo-300 transition">
        <input type="checkbox" class="modal-participant-cb rounded text-indigo-600" value="${escapeHtml(p.name)}" data-guest="${p.isGuest}" ${checked ? 'checked' : ''} onchange="onParticipantsChanged()">
        <span>${escapeHtml(p.name)}${guestBadge}</span>
      </label>
    `;
  }).join('');

  const payerSelect = document.getElementById('trip-payer');
  const prevPayer = payerSelect.value;
  payerSelect.innerHTML = allPeople.map(p =>
    `<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}${p.isGuest ? ' (Khách)' : ''}</option>`
  ).join('');
  if (prevPayer && allPeople.some(p => p.name === prevPayer)) {
    payerSelect.value = prevPayer;
  }

  onParticipantsChanged();
}

function showAddGuestInput() {
  const box = document.getElementById('guest-input-box');
  box.classList.remove('hidden');
  document.getElementById('input-guest-name').focus();
}

function hideAddGuestInput() {
  document.getElementById('guest-input-box').classList.add('hidden');
  document.getElementById('input-guest-name').value = '';
}

function confirmAddGuest() {
  const input = document.getElementById('input-guest-name');
  const name = input.value.trim();
  if (!name) return;

  const allNames = getAllAvailablePeopleInModal().map(p => p.name.toLowerCase());
  if (allNames.includes(name.toLowerCase())) {
    showToast(`"${name}" đã có trong danh sách`, 'warning');
    return;
  }

  currentGuests.push(name);
  hideAddGuestInput();
  renderModalParticipantsAndPayer();
  showToast(`Đã thêm khách "${name}" (chỉ cho chuyến đi này)`);
}

function onPayerChanged() {
  updatePreview();
}

function onParticipantsChanged() {
  renderEqualSelectedCheckboxes();
  renderCustomAmountsList();
  renderMultiRules();
  updatePreview();
}

function setSplitMode(mode) {
  currentSplitMode = mode;
  document.querySelectorAll('.split-tab').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.split-view').forEach(view => view.classList.add('hidden'));

  const btnMap = {
    equal_all: 'btn-split-equal-all',
    equal_selected: 'btn-split-equal-selected',
    custom_amounts: 'btn-split-custom',
    multi_rule: 'btn-split-multi'
  };
  const viewMap = {
    equal_all: 'split-view-equal-all',
    equal_selected: 'split-view-equal-selected',
    custom_amounts: 'split-view-custom-amounts',
    multi_rule: 'split-view-multi-rule'
  };

  document.getElementById(btnMap[mode])?.classList.add('active');
  document.getElementById(viewMap[mode])?.classList.remove('hidden');

  if (mode === 'multi_rule' && multiRules.length === 0) {
    addMultiRule('single');
  }
  updatePreview();
}

function renderEqualSelectedCheckboxes() {
  const participants = getSelectedParticipantsInModal();
  const container = document.getElementById('equal-selected-checkboxes');
  if (!container) return;

  const prev = new Set(Array.from(document.querySelectorAll('.equal-selected-cb:checked')).map(c => c.value));
  container.innerHTML = participants.map(p => {
    const checked = prev.size === 0 || prev.has(p.name);
    return `
      <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-semibold text-slate-700">
        <input type="checkbox" class="equal-selected-cb rounded text-indigo-600" value="${escapeHtml(p.name)}" ${checked ? 'checked' : ''} onchange="updatePreview()">
        <span>${escapeHtml(p.name)}</span>
      </label>
    `;
  }).join('');
}

function renderCustomAmountsList() {
  const participants = getSelectedParticipantsInModal();
  const container = document.getElementById('custom-amounts-list');
  if (!container) return;

  const oldValues = {};
  document.querySelectorAll('.custom-amount-input').forEach(inp => {
    oldValues[inp.dataset.name] = inp.value;
  });

  container.innerHTML = participants.map(p => `
    <div class="flex items-center justify-between gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
      <span class="text-xs sm:text-sm font-semibold text-slate-700">${escapeHtml(p.name)}</span>
      <div class="relative w-40">
        <input type="number" min="0" step="1000" data-name="${escapeHtml(p.name)}" value="${oldValues[p.name] || ''}" oninput="updatePreview()" placeholder="0" class="custom-amount-input w-full pr-7 pl-3 py-1.5 text-right text-xs sm:text-sm font-bold text-indigo-700 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500">
        <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">đ</span>
      </div>
    </div>
  `).join('');
}

function autoFillRemainingCustom() {
  const total = parseVND(document.getElementById('trip-amount').value);
  const inputs = Array.from(document.querySelectorAll('.custom-amount-input'));
  let sum = 0;
  const emptyInputs = [];

  inputs.forEach(inp => {
    const val = Number(inp.value) || 0;
    if (val > 0) sum += val;
    else emptyInputs.push(inp);
  });

  const remaining = total - sum;
  if (remaining > 0 && emptyInputs.length > 0) {
    const perPerson = Math.floor(remaining / emptyInputs.length);
    emptyInputs.forEach((inp, idx) => {
      inp.value = idx === 0 ? perPerson + (remaining - perPerson * emptyInputs.length) : perPerson;
    });
    updatePreview();
  }
}

// ==================== MULTI-RULE SPLIT ====================
function addMultiRule(type) {
  const participants = getSelectedParticipantsInModal();
  const firstPerson = participants[0]?.name || '';
  if (type === 'single') {
    multiRules.push({ id: Date.now() + Math.random(), type: 'single', name: firstPerson, amount: 0 });
  } else if (type === 'group_equal') {
    multiRules.push({ id: Date.now() + Math.random(), type: 'group_equal', names: participants.map(p => p.name), totalAmount: 0 });
  } else if (type === 'remainder_equal') {
    if (multiRules.some(r => r.type === 'remainder_equal')) {
      showToast('Đã có cụm chia phần còn lại rồi', 'warning');
      return;
    }
    multiRules.push({ id: Date.now() + Math.random(), type: 'remainder_equal', names: participants.map(p => p.name) });
  }
  renderMultiRules();
  updatePreview();
}

function removeMultiRule(id) {
  multiRules = multiRules.filter(r => r.id !== id);
  renderMultiRules();
  updatePreview();
}

function updateMultiRuleField(id, field, value) {
  const rule = multiRules.find(r => r.id === id);
  if (!rule) return;
  rule[field] = value;
  updatePreview();
}

function toggleMultiRulePerson(id, name) {
  const rule = multiRules.find(r => r.id === id);
  if (!rule) return;
  if (!Array.isArray(rule.names)) rule.names = [];
  if (rule.names.includes(name)) {
    rule.names = rule.names.filter(n => n !== name);
  } else {
    rule.names.push(name);
  }
  updatePreview();
}

function renderMultiRules() {
  const container = document.getElementById('multi-rules-container');
  if (!container) return;
  const participants = getSelectedParticipantsInModal();

  if (multiRules.length === 0) {
    container.innerHTML = '<p class="text-xs text-slate-400 italic text-center py-2">Chưa có cụm nào. Hãy bấm nút thêm cụm ở trên.</p>';
    return;
  }

  container.innerHTML = multiRules.map((rule, idx) => {
    if (rule.type === 'single') {
      const options = participants.map(p =>
        `<option value="${escapeHtml(p.name)}" ${rule.name === p.name ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
      ).join('');
      return `
        <div class="p-3 bg-white rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 justify-between">
          <div class="flex items-center space-x-2">
            <span class="text-xs font-bold text-indigo-600">#${idx + 1} Riêng 1 người:</span>
            <select onchange="updateMultiRuleField(${rule.id}, 'name', this.value)" class="text-xs font-semibold border border-slate-200 rounded-lg px-2 py-1.5">
              ${options}
            </select>
          </div>
          <div class="flex items-center space-x-2">
            <input type="number" min="0" step="1000" value="${rule.amount || ''}" oninput="updateMultiRuleField(${rule.id}, 'amount', Number(this.value))" placeholder="Số tiền" class="w-28 text-right text-xs font-bold border border-slate-200 rounded-lg px-2.5 py-1.5">
            <button type="button" onclick="removeMultiRule(${rule.id})" class="text-rose-500 hover:text-rose-700 p-1"><i class="fa-solid fa-trash-can text-xs"></i></button>
          </div>
        </div>
      `;
    }

    if (rule.type === 'group_equal') {
      const cbs = participants.map(p => `
        <label class="inline-flex items-center space-x-1 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs cursor-pointer">
          <input type="checkbox" ${rule.names.includes(p.name) ? 'checked' : ''} onchange="toggleMultiRulePerson(${rule.id}, '${escapeHtml(p.name)}')">
          <span>${escapeHtml(p.name)}</span>
        </label>
      `).join('');
      return `
        <div class="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-violet-600">#${idx + 1} Cụm chia đều:</span>
            <div class="flex items-center space-x-2">
              <input type="number" min="0" step="1000" value="${rule.totalAmount || ''}" oninput="updateMultiRuleField(${rule.id}, 'totalAmount', Number(this.value))" placeholder="Tổng tiền cụm" class="w-32 text-right text-xs font-bold border border-slate-200 rounded-lg px-2.5 py-1.5">
              <button type="button" onclick="removeMultiRule(${rule.id})" class="text-rose-500 hover:text-rose-700 p-1"><i class="fa-solid fa-trash-can text-xs"></i></button>
            </div>
          </div>
          <div class="flex flex-wrap gap-1.5">${cbs}</div>
        </div>
      `;
    }

    // remainder_equal
    const cbs = participants.map(p => `
      <label class="inline-flex items-center space-x-1 px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50/50 text-xs cursor-pointer">
        <input type="checkbox" ${rule.names.includes(p.name) ? 'checked' : ''} onchange="toggleMultiRulePerson(${rule.id}, '${escapeHtml(p.name)}')">
        <span>${escapeHtml(p.name)}</span>
      </label>
    `).join('');
    return `
      <div class="p-3 bg-indigo-50/40 rounded-xl border border-indigo-200 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-indigo-700">#${idx + 1} Chia đều phần tiền còn lại cho:</span>
          <button type="button" onclick="removeMultiRule(${rule.id})" class="text-rose-500 hover:text-rose-700 p-1"><i class="fa-solid fa-trash-can text-xs"></i></button>
        </div>
        <div class="flex flex-wrap gap-1.5">${cbs}</div>
      </div>
    `;
  }).join('');
}

function buildSplitConfig() {
  if (currentSplitMode === 'equal_all') {
    return { mode: 'equal_all' };
  }
  if (currentSplitMode === 'equal_selected') {
    const selectedNames = Array.from(document.querySelectorAll('.equal-selected-cb:checked')).map(c => c.value);
    return { mode: 'equal_selected', selectedNames };
  }
  if (currentSplitMode === 'custom_amounts') {
    const amounts = {};
    document.querySelectorAll('.custom-amount-input').forEach(inp => {
      amounts[inp.dataset.name] = Number(inp.value) || 0;
    });
    return { mode: 'custom_amounts', amounts };
  }
  return { mode: 'multi_rule', rules: multiRules };
}

async function updatePreview() {
  const total_amount = parseVND(document.getElementById('trip-amount')?.value);
  const payer_name = document.getElementById('trip-payer')?.value;
  const participants = getSelectedParticipantsInModal();
  const split_config = buildSplitConfig();

  const bar = document.getElementById('allocation-status-bar');
  if (!bar) return;

  try {
    const res = await fetch('/api/preview-split', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ total_amount, payer_name, participants, split_config })
    });
    const data = await res.json();

    const statusColor = data.isValid && total_amount > 0
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : 'bg-amber-50 border-amber-200 text-amber-900';

    const sharesList = Object.entries(data.userShares || {})
      .filter(([, amt]) => amt > 0)
      .map(([name, amt]) => `<span class="px-2 py-0.5 rounded bg-white border border-slate-200 text-xs"><strong>${escapeHtml(name)}</strong>: ${formatVND(amt)}</span>`)
      .join(' ');

    bar.className = `p-4 rounded-2xl border transition-all space-y-2 ${statusColor}`;
    bar.innerHTML = `
      <div class="flex items-center justify-between text-xs sm:text-sm font-bold">
        <span>Đã phân bổ: ${formatVND(data.totalAllocated)} / ${formatVND(total_amount)}</span>
        <span>${data.difference === 0 ? '✅ Khớp 100%' : `Chênh lệch: ${formatVND(data.difference)}`}</span>
      </div>
      <div class="flex flex-wrap gap-1.5">${sharesList || '<span class="text-xs opacity-70">Chưa có phân bổ</span>'}</div>
    `;
  } catch (err) {
    // ignore preview errors
  }
}

async function handleCreateTrip(e) {
  e.preventDefault();
  const date = document.getElementById('trip-date').value;
  const category = document.getElementById('trip-category').value;
  const name = document.getElementById('trip-name').value.trim();
  const total_amount = parseVND(document.getElementById('trip-amount').value);
  const payer_name = document.getElementById('trip-payer').value;
  const notes = document.getElementById('trip-notes').value.trim();
  const participants = getSelectedParticipantsInModal();
  const payer_is_guest = currentGuests.includes(payer_name);
  const split_config = buildSplitConfig();

  try {
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        name,
        category,
        total_amount,
        payer_name,
        payer_is_guest,
        participants,
        split_config,
        notes
      })
    });

    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Không thể lưu chuyến đi', 'error');
      return;
    }

    showToast('Đã lưu chuyến đi và tạo danh sách nợ!');
    closeNewTripModal();
    await loadTrips();
    await loadStatistics();
  } catch (err) {
    showToast('Lỗi kết nối server', 'error');
  }
}

// ==================== STATISTICS & SETTLEMENT ====================
async function loadStatistics() {
  try {
    const res = await fetch('/api/statistics');
    const stats = await res.json();

    // Quick stats bar
    document.getElementById('quick-total-spending').textContent = formatVND(stats.totalSpending);
    document.getElementById('quick-unpaid-debt').textContent = formatVND(stats.totalUnpaidDebt);
    document.getElementById('quick-paid-debt').textContent = formatVND(stats.totalPaidDebt);
    document.getElementById('quick-trips-count').textContent = stats.totalTrips;

    renderSimplifiedSettlements(stats.simplifiedPayments || []);
    renderDirectPairDebts(stats.directPairDebts || []);
    renderCategoryStats(stats.categoryStats || []);
    renderMemberStatsTable(stats.memberStats || [], stats.netBalances || {});
  } catch (err) {
    showToast('Lỗi tải dữ liệu thống kê', 'error');
  }
}

function renderSimplifiedSettlements(payments) {
  const container = document.getElementById('simplified-settlements-list');
  if (!container) return;

  if (payments.length === 0) {
    container.innerHTML = `
      <div class="col-span-full p-4 rounded-2xl bg-white/10 border border-white/20 text-center text-sm text-indigo-100">
        🎉 Tuyệt vời! Hiện tại không có khoản nợ nào cần thanh toán.
      </div>
    `;
    return;
  }

  container.innerHTML = payments.map(p => `
    <div class="p-4 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-between">
      <div class="flex items-center space-x-2 text-sm">
        <span class="font-bold text-amber-300">${escapeHtml(p.from)}</span>
        <i class="fa-solid fa-arrow-right text-indigo-300 text-xs"></i>
        <span class="font-bold text-emerald-300">${escapeHtml(p.to)}</span>
      </div>
      <span class="font-extrabold text-base text-white">${formatVND(p.amount)}</span>
    </div>
  `).join('');
}

function renderDirectPairDebts(pairDebts) {
  const container = document.getElementById('direct-pair-debts-list');
  if (!container) return;

  if (pairDebts.length === 0) {
    container.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">Không có nợ tồn đọng.</p>';
    return;
  }

  container.innerHTML = pairDebts.map(d => `
    <div class="flex items-center justify-between py-2.5 text-xs sm:text-sm">
      <div>
        <span class="font-bold text-slate-800">${escapeHtml(d.debtor)}</span>
        <span class="text-slate-400 mx-1.5">nợ</span>
        <span class="font-bold text-indigo-700">${escapeHtml(d.creditor)}</span>
      </div>
      <span class="font-bold text-rose-600">${formatVND(d.amount)}</span>
    </div>
  `).join('');
}

function renderCategoryStats(categoryStats) {
  const listEl = document.getElementById('category-breakdown-list');
  const canvas = document.getElementById('categoryChart');
  if (!listEl || !canvas) return;

  const colors = ['#4f46e5', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#64748b'];

  if (categoryStats.length === 0) {
    listEl.innerHTML = '<p class="text-xs text-slate-400">Chưa có dữ liệu chi tiêu.</p>';
  } else {
    listEl.innerHTML = categoryStats.map((c, idx) => `
      <div class="space-y-1">
        <div class="flex justify-between text-xs font-semibold">
          <span class="text-slate-700">${escapeHtml(c.category)}</span>
          <span class="text-slate-600">${formatVND(c.amount)} (${c.percentage}%)</span>
        </div>
        <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full rounded-full" style="width: ${c.percentage}%; background-color: ${colors[idx % colors.length]}"></div>
        </div>
      </div>
    `).join('');
  }

  if (categoryChartInstance) {
    categoryChartInstance.destroy();
  }

  categoryChartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: categoryStats.map(c => c.category),
      datasets: [{
        data: categoryStats.map(c => c.amount),
        backgroundColor: categoryStats.map((_, idx) => colors[idx % colors.length]),
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      cutout: '68%'
    }
  });
}

function renderMemberStatsTable(memberStats, netBalances) {
  const tbody = document.getElementById('member-stats-tbody');
  if (!tbody) return;

  tbody.innerHTML = memberStats.map(m => {
    const net = Math.round(netBalances[m.name] || 0);
    const netClass = net > 0 ? 'text-emerald-600 font-bold' : net < 0 ? 'text-rose-600 font-bold' : 'text-slate-400';
    const netText = net > 0 ? `+${formatVND(net)}` : formatVND(net);

    return `
      <tr class="hover:bg-slate-50/70 transition">
        <td class="px-6 py-3.5 font-bold text-slate-800">${escapeHtml(m.name)}</td>
        <td class="px-6 py-3.5 text-right">${formatVND(m.totalPaidForOthers)}</td>
        <td class="px-6 py-3.5 text-right text-rose-600 font-semibold">${formatVND(m.unpaidDebt)}</td>
        <td class="px-6 py-3.5 text-right text-emerald-600 font-semibold">${formatVND(m.uncollectedDebt)}</td>
        <td class="px-6 py-3.5 text-right ${netClass}">${netText}</td>
      </tr>
    `;
  }).join('');
}
