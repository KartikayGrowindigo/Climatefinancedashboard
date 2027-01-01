"use strict";

const byId = (id) => document.getElementById(id);
const batches = [
  { id: "AADI-RM-22", type: "Removal", vintage: 2022, capacity: 1860, price: 32 },
  { id: "AADI-RD-22", type: "Reduction", vintage: 2022, capacity: 1300, price: 19 },
  { id: "AADI-RM-21", type: "Removal", vintage: 2021, capacity: 1340, price: 32 },
  { id: "AADI-RD-21", type: "Reduction", vintage: 2021, capacity: 800, price: 19 },
];
const initialState = {
  sales: [
    { buyer: "Example Buyer A", batch: "AADI-RM-22", quantity: 60, price: 31, date: "2026-12-17T12:00:00Z" },
    { buyer: "Example Buyer B", batch: "AADI-RD-22", quantity: 100, price: 18.5, date: "2026-12-16T12:00:00Z" },
    { buyer: "Example Buyer C", batch: "AADI-RM-21", quantity: 140, price: 30, date: "2026-12-15T12:00:00Z" },
  ],
  requests: [],
};
const storageKey = "grow-indigo-aadi-demo-v1";
const number = new Intl.NumberFormat("en-IN");
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const dialog = byId("transaction-dialog");
const form = byId("transaction-form");
const fields = form.elements;
const priceInput = fields.namedItem("price");
const batchInput = fields.namedItem("batch");
const quantityInput = fields.namedItem("quantity");
const notice = byId("notice");
let state = initialState;
let useStorage = true;
let mode = "request";
let requestId;
let noticeTimer;

function readState() {
  if (useStorage) {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : initialState;
    } catch {
      useStorage = false;
    }
  }
  return state;
}

function writeState(next) {
  state = next;
  if (useStorage) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      useStorage = false;
    }
  }
}

function changeState(action) {
  const update = () => {
    state = readState();
    return action();
  };
  if (location.protocol !== "file:" && navigator.locks) {
    return navigator.locks.request(storageKey, update);
  }
  return Promise.resolve().then(update);
}

function available(batch) {
  const sold = state.sales.reduce((sum, sale) => sum + (sale.batch === batch.id ? sale.quantity : 0), 0);
  return batch.capacity - sold;
}

function announce(message) {
  clearTimeout(noticeTimer);
  notice.hidden = false;
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 5000);
}

function row(values, classes = {}) {
  const tr = document.createElement("tr");
  values.forEach((value, index) => {
    const td = tr.insertCell();
    if (classes[index]) td.className = classes[index];
    if (value instanceof Node) td.append(value);
    else td.textContent = value;
  });
  return tr;
}

function emptyRow(message, columns) {
  const tr = row([message], { 0: "empty" });
  tr.cells[0].colSpan = columns;
  return tr;
}

function typeLabel(type) {
  const badge = document.createElement("span");
  badge.className = "type " + type.toLowerCase();
  badge.textContent = type;
  return badge;
}

function renderBatches() {
  const query = byId("batch-search").value.trim().toLowerCase();
  const type = byId("type-filter").value;
  const vintage = byId("vintage-filter").value;
  const filtered = batches.filter((batch) =>
    batch.id.toLowerCase().includes(query) &&
    (!type || batch.type === type) &&
    (!vintage || String(batch.vintage) === vintage),
  );
  const rows = filtered.map((batch) => row(
    [batch.id, typeLabel(batch.type), batch.vintage, "India", number.format(available(batch))],
    { 0: "batch-id", 4: "numeric" },
  ));
  byId("batch-rows").replaceChildren(...(rows.length ? rows : [emptyRow("No batches match your filters.", 5)]));
  byId("batch-count").textContent = "Showing " + filtered.length + " of " + batches.length + " batches";
}

function render() {
  const balances = { Removal: 0, Reduction: 0 };
  for (const batch of batches) balances[batch.type] += available(batch);
  byId("total").textContent = number.format(balances.Removal + balances.Reduction);
  byId("removal").textContent = number.format(balances.Removal);
  byId("reduction").textContent = number.format(balances.Reduction);
  byId("sale-button").disabled = byId("request-button").disabled = !batches.some((batch) => available(batch) > 0);
  renderBatches();
  byId("sale-rows").replaceChildren(...state.sales.map((sale) => {
    const batch = batches.find(({ id }) => id === sale.batch);
    return row([
      sale.buyer, sale.batch, typeLabel(batch.type), date.format(new Date(sale.date)),
      number.format(sale.quantity), currency.format(sale.price),
    ], { 4: "numeric", 5: "numeric" });
  }));
  const requests = state.requests.map((request) => {
    let action = "";
    if (!request.confirmed) {
      action = document.createElement("button");
      action.type = "button";
      action.className = "text-button";
      action.textContent = "Record as sale";
      action.setAttribute("aria-label", "Record request from " + request.buyer + " as a sale");
      action.addEventListener("click", () => openTransaction("sale", request));
    }
    return row([
      request.buyer, request.batch, date.format(new Date(request.date)), number.format(request.quantity),
      request.confirmed ? "Sale recorded" : "Pending", action,
    ], { 3: "numeric" });
  });
  byId("request-rows").replaceChildren(...(requests.length ? requests : [emptyRow("No purchase requests yet.", 6)]));
}

function updateStock(useSamplePrice = false) {
  const batch = batches.find(({ id }) => id === batchInput.value);
  const stock = batch ? available(batch) : 0;
  quantityInput.max = stock;
  byId("stock-hint").textContent = number.format(stock) + " VCUs available in this batch";
  if (useSamplePrice && batch && mode === "sale") priceInput.value = batch.price;
}

function openTransaction(kind, request) {
  state = readState();
  mode = kind;
  requestId = request?.id;
  form.reset();
  byId("form-error").hidden = true;
  const isSale = mode === "sale";
  const choices = request ? batches.filter(({ id }) => id === request.batch) : batches.filter((batch) => available(batch) > 0);
  if (!choices.length || (request && available(choices[0]) < request.quantity)) {
    render();
    announce("The requested quantity exceeds the batch’s current availability.");
    return;
  }
  byId("dialog-title").textContent = isSale ? "Record demo sale" : "Request credits";
  byId("dialog-description").textContent = isSale
    ? "A recorded sale reduces the available balance for this batch."
    : "Your request will appear in the team view for review. Availability changes when a sale is recorded.";
  byId("submit-transaction").textContent = isSale ? "Record sale" : "Submit request";
  byId("price-field").hidden = !isSale;
  priceInput.disabled = !isSale;
  priceInput.required = isSale;
  batchInput.replaceChildren(...choices.map((batch) => new Option(
    batch.id + " · " + batch.type + " · " + batch.vintage, batch.id,
  )));
  fields.namedItem("buyer").value = request?.buyer ?? "";
  fields.namedItem("buyer").readOnly = Boolean(request);
  quantityInput.value = request?.quantity ?? (isSale ? 100 : "");
  quantityInput.readOnly = Boolean(request);
  batchInput.value = request?.batch ?? (isSale && choices.some(({ id }) => id === "AADI-RD-22") ? "AADI-RD-22" : choices[0].id);
  updateStock(true);
  if (isSale && !request) quantityInput.value = Math.min(100, Number(quantityInput.max));
  dialog.showModal();
}

async function submitTransaction(event) {
  event.preventDefault();
  const data = new FormData(form);
  const entry = {
    buyer: String(data.get("buyer")).trim(),
    batch: data.get("batch"),
    quantity: Number(data.get("quantity")),
    date: new Date().toISOString(),
  };
  const batch = batches.find(({ id }) => id === entry.batch);
  const price = Number(data.get("price"));
  const transactionMode = mode;
  const pendingRequestId = requestId;
  const submit = byId("submit-transaction");
  submit.disabled = true;
  try {
    await changeState(() => {
      if (!entry.buyer) throw new Error("Enter a buyer or organization name.");
      if (!batch || !Number.isSafeInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > available(batch)) {
        throw new Error("Enter a quantity within the batch’s available balance.");
      }
      if (transactionMode === "request") {
        const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + "-" + Math.random();
        writeState({ ...state, requests: [{ ...entry, id, confirmed: false }, ...state.requests] });
        return;
      }
      if (!Number.isFinite(price) || price <= 0 || price > 1000000) throw new Error("Enter a valid price per VCU.");
      if (pendingRequestId && !state.requests.some((request) => request.id === pendingRequestId && !request.confirmed)) {
        throw new Error("This request is no longer pending.");
      }
      writeState({
        sales: [{ ...entry, price }, ...state.sales],
        requests: state.requests.map((request) => request.id === pendingRequestId ? { ...request, confirmed: true } : request),
      });
    });
    dialog.close();
    render();
    announce(transactionMode === "sale" ? number.format(entry.quantity) + " VCUs sold. Availability updated." : "Purchase request submitted.");
  } catch (error) {
    updateStock();
    byId("form-error").textContent = error.message;
    byId("form-error").hidden = false;
    render();
  } finally {
    submit.disabled = false;
  }
}

for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    document.querySelector("[data-view][aria-current]").removeAttribute("aria-current");
    button.setAttribute("aria-current", "page");
    byId("buyer-view").hidden = button.dataset.view !== "buyer";
    byId("team-view").hidden = button.dataset.view !== "team";
  });
}

for (const vintage of [...new Set(batches.map((batch) => batch.vintage))]) {
  byId("vintage-filter").add(new Option(vintage, vintage));
}
byId("batch-search").addEventListener("input", renderBatches);
byId("type-filter").addEventListener("change", renderBatches);
byId("vintage-filter").addEventListener("change", renderBatches);
byId("request-button").addEventListener("click", () => openTransaction("request"));
byId("sale-button").addEventListener("click", () => openTransaction("sale"));
byId("close-dialog").addEventListener("click", () => dialog.close());
byId("cancel-dialog").addEventListener("click", () => dialog.close());
batchInput.addEventListener("change", () => updateStock(true));
form.addEventListener("submit", submitTransaction);
byId("reset-button").addEventListener("click", async () => {
  if (!window.confirm("Restore the sample balances, sales and requests?")) return;
  await changeState(() => writeState(initialState));
  render();
  announce("Demo data restored.");
});
window.addEventListener("storage", (event) => {
  if (event.key !== storageKey && event.key !== null) return;
  state = readState();
  render();
  if (dialog.open) updateStock();
});

state = readState();
render();
