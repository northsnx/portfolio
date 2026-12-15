import { app, db } from "./firebase.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  collection, doc, getDocFromServer, getDocsFromServer, runTransaction, setDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const auth = getAuth(app);
const byId = id => document.getElementById(id);
const status = byId("status");
const loginForm = byId("login-form");
const editor = byId("editor-form");
const fields = byId("fields");
const items = byId("items");
const language = byId("language");
const listing = byId("listing");
const search = byId("search");
const translationFilter = byId("translation-filter");

const name = ["name", "ชื่อ", "text", true];
const image = ["img", "URL หรือพาธรูปภาพ"];
const icon = ["icon", "คลาสไอคอน Font Awesome"];
const description = ["desc", "คำอธิบาย", "multiline"];
const link = ["link", "ลิงก์"];
const duration = ["duration", "ช่วงเวลา"];
const visible = ["isEnabled", "แสดงบนหน้า Portfolio", "checkbox"];
const position = key => [key, "ลำดับบนหน้าเว็บ", "number", true];
const sections = {
  profile: ["โปรไฟล์", [
    ["hero.name", "ชื่อ"], ["hero.edu", "การศึกษา / ตำแหน่ง"],
    ["hero.about", "แนะนำตัว", "multiline"], ["hero.about2", "แนะนำตัวเพิ่มเติม", "multiline"],
    ["image", "URL หรือพาธรูปโปรไฟล์"], ["quote2", "ข้อความส่วนติดต่อ"],
    ["quote", "ข้อความส่วนติดต่อเพิ่มเติม"]
  ]],
  skills: ["ทักษะ", [name, icon, position("id")], "id", 1],
  company: ["ประสบการณ์", [name, ["job", "ตำแหน่ง"], duration, description, image, position("id")], "id", -1],
  education: ["การศึกษา", [name, ["level", "ระดับการศึกษา"], duration, description, image, position("id"), visible], "id", -1],
  projects: ["โปรเจกต์", [
    name, description, ["desc-full", "รายละเอียดฉบับเต็ม", "multiline"], image, link,
    ["tags", "เทคโนโลยี (หนึ่งรายการต่อบรรทัด)", "lines"],
    ["keyword", "คีย์เวิร์ด", "keywords"], position("order"), visible
  ], "order", -1],
  certificates: ["ใบรับรอง", [
    name, ["company", "ผู้ออกใบรับรอง"], ["cerID", "เลขใบรับรอง"], ["issued", "วันที่ออก"],
    ["expires", "วันหมดอายุ"], image, position("order")
  ], "order", -1],
  contacts: ["ช่องทางติดต่อ", [name, description, icon, ["btn", "ข้อความบนปุ่ม"], link]]
};

const sectionHelp = {
  profile: "แก้รูปโปรไฟล์ ข้อความแนะนำตัว และข้อความส่วนติดต่อ",
  skills: "จัดการทักษะและไอคอน เว็บแสดงตามลำดับจากเลขน้อยไปมาก",
  company: "จัดการประวัติการทำงาน เว็บแสดงตามลำดับจากเลขมากไปน้อย",
  education: "จัดการประวัติการศึกษาและเลือกว่าจะให้แต่ละรายการแสดงบนเว็บหรือไม่",
  projects: "จัดการผลงาน รูปภาพ เทคโนโลยี และลิงก์ของแต่ละโปรเจกต์",
  certificates: "จัดการใบรับรอง ผู้ออกใบรับรอง และวันที่",
  contacts: "จัดการลิงก์ช่องทางติดต่อและปุ่มดาวน์โหลดเรซูเม่"
};

let section = "profile";
let records = [];
let localized = { en: [], th: [] };
let editing;
let controls = [];
let busy = false;

function report(message = "", error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

async function perform(action, failure) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button, select, input, textarea").forEach(control => { control.disabled = true; });
  try {
    await action();
  } catch (error) {
    report(error.code === "permission-denied" ? "Firestore ปฏิเสธการเข้าถึง กรุณาตรวจสอบสิทธิ์ผู้ดูแลและ Security Rules" : failure, true);
  } finally {
    busy = false;
    document.querySelectorAll("button, select, input, textarea").forEach(control => { control.disabled = false; });
  }
}

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function button(text, action) {
  const node = element("button", text);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function addField(parent, label, type, value, required) {
  const wrapper = element("label", label);
  const multiline = type === "multiline" || type === "lines";
  const input = element(multiline ? "textarea" : "input");
  if (multiline) {
    input.rows = 3;
    wrapper.className = "wide";
  } else {
    input.type = type;
    if (type === "number") input.step = "any";
  }
  if (type === "checkbox") {
    input.checked = value === true;
    wrapper.className = "check-field";
  } else {
    input.value = type === "lines" && Array.isArray(value) ? value.join("\n") : value ?? "";
  }
  input.required = required || false;
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

function keywordField(parent, label, value) {
  const group = element("fieldset");
  group.className = "wide";
  group.append(element("legend", label));
  const rows = element("div");
  function addRow(keyword = {}) {
    const row = element("div");
    row.className = "keyword";
    const title = addField(row, "หัวข้อ", "text", keyword.title);
    const desc = addField(row, "รายละเอียด", "multiline", keyword.desc);
    row.readKeyword = () => ({ ...keyword, title: title.value.trim(), desc: desc.value.trim() });
    row.append(button("เอาคีย์เวิร์ดออก", () => row.remove()));
    rows.append(row);
    return title;
  }
  if (Array.isArray(value)) value.forEach(keyword => addRow(keyword ?? {}));
  group.append(rows, button("+ เพิ่มคีย์เวิร์ด", () => addRow().focus()));
  parent.append(group);
  return () => Array.from(rows.children, row => row.readKeyword()).filter(keyword => keyword.title || keyword.desc);
}

function readField(input, type) {
  if (type === "checkbox") return input.checked;
  if (type === "number") return input.valueAsNumber;
  if (type === "lines") return input.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return input.value.trim();
}

function closeEditor() {
  editor.hidden = true;
  editing = undefined;
  controls = [];
  fields.replaceChildren();
}

function buildFields(parent, schema, data, lang) {
  return schema.map(([key, label, type = "text", required]) => {
    const value = key.split(".").reduce((container, part) => container?.[part], data);
    let read;
    if (type === "keywords") {
      read = keywordField(parent, label, value);
    } else {
      const input = addField(parent, label, type, value, required);
      if (type === "number") {
        const hint = element("small", sections[section][3] === 1 ? "เลขน้อยแสดงก่อน" : "เลขมากแสดงก่อน");
        hint.id = "order-hint";
        input.setAttribute("aria-describedby", hint.id);
        input.parentElement.append(hint);
      }
      read = () => readField(input, type);
    }
    return { key, lang, read, initial: JSON.stringify(read()) };
  });
}

function editProfile(record) {
  editing = record;
  fields.replaceChildren();
  controls = buildFields(fields, sections.profile[1], record.data);
  byId("edit-heading").hidden = true;
  byId("cancel").hidden = true;
  byId("remove").hidden = true;
  editor.hidden = false;
}

function itemTitle(record) {
  return record?.data.name || record?.ref.id || "";
}

function makePairPicker(entry, lang) {
  const other = lang === "en" ? "th" : "en";
  const alternatives = localized[other].filter(record => !record.data.translationId);
  if (!alternatives.length) return;
  const label = element("label", "จับคู่กับรายการ" + (other === "th" ? "ภาษาไทย" : "ภาษาอังกฤษ") + "ที่มีอยู่");
  label.className = "wide";
  const picker = element("select");
  const placeholder = element("option", "เลือกรายการเดิม หรือกรอกคำแปลใหม่ด้านล่าง");
  placeholder.value = "";
  picker.append(placeholder);
  for (const record of alternatives) {
    const option = element("option", itemTitle(record) + " · " + record.ref.id);
    option.value = record.ref.id;
    picker.append(option);
  }
  picker.addEventListener("change", () => {
    const selected = alternatives.find(record => record.ref.id === picker.value);
    if (selected && discardChanges()) editEntry({ ...entry, [other]: selected, joining: true });
    else picker.value = "";
  });
  label.append(picker);
  fields.append(label);
}

function editEntry(entry) {
  const [, schema, order] = sections[section];
  const isNew = !entry.en && !entry.th;
  editing = { entry, refs: {} };
  controls = [];
  fields.replaceChildren();
  listing.hidden = true;
  byId("add").hidden = true;
  byId("edit-heading").hidden = false;
  byId("edit-title").textContent = isNew ? "เพิ่ม" + sections[section][0] + "สองภาษา"
    : "แก้ไข " + (itemTitle(entry.th) || itemTitle(entry.en));
  byId("cancel").hidden = false;
  byId("remove").hidden = isNew || Boolean(entry.joining);

  if (entry.joining) {
    const hint = element("p", "กดบันทึกเพื่อจับคู่รายการทั้งสองภาษา");
    hint.className = "wide";
    fields.append(hint);
  }
  if (!isNew && !entry.joining && !(entry.en && entry.th)) {
    makePairPicker(entry, entry.en ? "en" : "th");
  }
  if (order) {
    const highest = records.reduce((max, row) =>
      Math.max(max, Number(row.en?.data[order]) || 0, Number(row.th?.data[order]) || 0), 0);
    const value = entry.en?.data[order] ?? entry.th?.data[order] ?? highest + 1;
    controls.push(...buildFields(fields, schema.filter(([key]) => key === order), { [order]: value }));
  }

  for (const [lang, title] of [["th", "ภาษาไทย"], ["en", "English"]]) {
    const group = element("fieldset");
    group.className = "fields locale-fields";
    group.lang = lang;
    group.append(element("legend", title));
    const record = entry[lang];
    const ref = record?.ref ?? doc(collection(profileRef(lang), section));
    editing.refs[lang] = ref;
    const data = record?.data ?? { isEnabled: true };
    const localeSchema = schema.filter(([key]) => key !== order).map(([key, label, type, required]) =>
      [key, label, type, required && (isNew || Boolean(record))]);
    controls.push(...buildFields(group, localeSchema, data, lang));
    fields.append(group);
  }
  editor.hidden = false;
  fields.querySelector('input[type="text"]')?.focus();
}

function dirty() {
  return Boolean(editing?.entry?.joining) || controls.some(({ read, initial }) => JSON.stringify(read()) !== initial);
}

function discardChanges() {
  return !editing || !dirty()
    || window.confirm("มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการออกจากแบบฟอร์มหรือไม่?");
}

function profileRef(lang = language.value) {
  return doc(db, "portfolio", lang);
}

function renderList() {
  const [, , order] = sections[section];
  const term = search.value.trim().toLocaleLowerCase();
  const filter = translationFilter.value;
  const matches = records.filter(entry => {
    const complete = Boolean(entry.en && entry.th);
    if ((filter === "missing" && complete) || (filter === "complete" && !complete)) return false;
    return ["en", "th"].some(lang => {
      const data = entry[lang]?.data;
      return data && [data.name, data.desc, data.job, data.level, data.company]
        .some(value => String(value ?? "").toLocaleLowerCase().includes(term));
    });
  });

  items.replaceChildren();
  items.classList.toggle("ordered", Boolean(order));
  for (const entry of matches) {
    const row = element("li");
    const title = itemTitle(entry.th) || itemTitle(entry.en);
    if (order) {
      const enOrder = entry.en?.data[order];
      const thOrder = entry.th?.data[order];
      const position = element("div");
      position.className = "item-position";
      const caption = element("span", "ลำดับ");
      position.append(caption);
      if (entry.en && entry.th && enOrder !== thOrder) {
        position.append(element("small", "ไทย " + (thOrder ?? "—")), element("small", "EN " + (enOrder ?? "—")));
      } else {
        position.append(element("span", enOrder ?? thOrder ?? "—"));
      }
      row.append(position);
    }
    const paired = entry.en && entry.th;
    const names = element("div");
    names.className = "item-names";
    const primary = element("strong", title);
    primary.lang = entry.th ? "th" : "en";
    names.append(primary);
    if (paired) {
      const subtitle = element("span", itemTitle(entry.en));
      subtitle.className = "item-translation";
      subtitle.lang = "en";
      names.append(subtitle);
    } else {
      const badge = element("span", entry.th ? "ขาดภาษาอังกฤษ" : "ขาดภาษาไทย");
      badge.className = "missing-translation";
      names.append(badge);
    }
    const action = button(paired ? "แก้ไข" : "แก้ไข / จับคู่", () => {
      if (!busy && discardChanges()) editEntry(entry);
    });
    action.setAttribute("aria-label", (paired ? "แก้ไข " : "แก้ไขหรือจับคู่ ") + title);
    row.append(names, action);
    items.append(row);
  }
  byId("count").textContent = term || filter !== "all"
    ? matches.length + " จาก " + records.length + " รายการ"
    : records.length + " รายการ";
  byId("empty").hidden = matches.length > 0;
  byId("empty").textContent = records.length
    ? "ไม่พบรายการที่ตรงกับคำค้นหรือสถานะที่เลือก"
    : "ยังไม่มีรายการในหมวดนี้ กดปุ่มเพิ่มรายการเพื่อเริ่มต้น";
}

function showList() {
  closeEditor();
  listing.hidden = false;
  byId("add").hidden = false;
  renderList();
}

async function loadSection({ keepSearch = false } = {}) {
  closeEditor();
  listing.hidden = true;
  items.replaceChildren();
  if (!keepSearch) {
    search.value = "";
    translationFilter.value = "all";
  }
  records = [];
  byId("empty").hidden = true;
  byId("add").hidden = true;
  const [title, , order, direction] = sections[section];
  language.closest("label").hidden = section !== "profile";
  byId("section-title").textContent = title;
  byId("section-help").textContent = sectionHelp[section];
  byId("add").textContent = "+ เพิ่ม" + title;
  for (const tab of byId("sections").children) {
    tab.setAttribute("aria-current", String(tab.dataset.section === section));
  }
  report("กำลังโหลดข้อมูล…");
  if (section === "profile") {
    const snapshot = await getDocFromServer(profileRef());
    editProfile({ ref: snapshot.ref, data: snapshot.data(), exists: snapshot.exists() });
  } else {
    const [en, th] = await Promise.all(["en", "th"].map(async lang => {
      const snapshot = await getDocsFromServer(collection(profileRef(lang), section));
      return snapshot.docs.map(row => ({ ref: row.ref, data: row.data() }));
    }));
    localized = { en, th };
    const thaiById = new Map(th.map(record => [record.ref.id, record]));
    records = en.map(record => {
      const thai = thaiById.get(record.data.translationId);
      if (thai?.data.translationId !== record.ref.id) return { en: record };
      thaiById.delete(thai.ref.id);
      return { en: record, th: thai };
    });
    records.push(...Array.from(thaiById.values(), record => ({ th: record })));
    if (order) {
      const readOrder = row => Number(row.en?.data[order] ?? row.th?.data[order]) || 0;
      records.sort((a, b) => (readOrder(a) - readOrder(b)) * direction);
    }
    showList();
  }
  report();
}

for (const [key, [label]] of Object.entries(sections)) {
  const tab = button(label, () => {
    if (busy || !discardChanges()) return;
    section = key;
    void perform(loadSection, "โหลดข้อมูลไม่สำเร็จ ลองเลือกหมวดนี้อีกครั้ง");
  });
  tab.dataset.section = key;
  byId("sections").append(tab);
}

let previousLanguage = language.value;
language.addEventListener("change", () => {
  if (!discardChanges()) {
    language.value = previousLanguage;
    return;
  }
  previousLanguage = language.value;
  void perform(loadSection, "โหลดข้อมูลไม่สำเร็จ ลองเลือกหมวดอีกครั้ง");
});

byId("add").onclick = () => {
  if (busy || !discardChanges()) return;
  editEntry({});
};
function returnToList() {
  if (busy || !discardChanges()) return;
  showList();
  (items.querySelector("button") || byId("add")).focus();
}

byId("cancel").onclick = returnToList;
byId("back").onclick = returnToList;
search.addEventListener("input", renderList);
translationFilter.addEventListener("change", renderList);

editor.addEventListener("submit", event => {
  event.preventDefault();
  if (!editing || busy) return;
  if (editing.entry) {
    saveEntry();
    return;
  }
  const { ref, exists } = editing;
  const patch = {};
  for (const { key, read, initial } of controls) {
    const value = read();
    if (!exists || JSON.stringify(value) !== initial) patch[key] = value;
  }
  if (!Object.keys(patch).length) {
    report("ไม่มีการแก้ไขให้บันทึก");
    return;
  }
  void perform(async () => {
    report("กำลังบันทึก…");
    if (exists) {
      await updateDoc(ref, patch);
    } else if (section === "profile") {
      const { "hero.name": name, "hero.edu": edu, "hero.about": about, "hero.about2": about2, ...rest } = patch;
      await setDoc(ref, { ...rest, hero: { name, edu, about, about2 } }, { merge: true });
    } else {
      await setDoc(ref, patch);
    }
    await refreshAfterWrite("บันทึกแล้ว");
  }, "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
});

async function refreshAfterWrite(message) {
  try {
    await loadSection({ keepSearch: true });
    report(message);
  } catch {
    report(message + " แต่โหลดรายการล่าสุดไม่สำเร็จ ลองเลือกหมวดนี้อีกครั้ง", true);
  }
}

function saveEntry() {
  const { entry, refs } = editing;
  const [, , order] = sections[section];
  const changes = { en: {}, th: {} };
  const languages = ["en", "th"];
  const sharedPosition = order ? controls.find(control => control.key === order).read() : undefined;
  const targetLanguages = languages.filter(lang =>
    entry[lang] || controls.find(control => control.lang === lang && control.key === "name").read()
  );
  if ((!entry.en && !entry.th && targetLanguages.length !== 2) ||
      targetLanguages.some(lang => !controls.find(control => control.lang === lang && control.key === "name").read())) {
    report("กรอกชื่อรายการของแต่ละภาษาที่ต้องการบันทึก", true);
    return;
  }
  for (const lang of languages) {
    const localizedControls = controls.filter(control => control.lang === lang);
    if (!targetLanguages.includes(lang)) {
      if (localizedControls.some(({ read, initial }) => JSON.stringify(read()) !== initial)) {
        report("กรอกชื่อของอีกภาษาก่อนบันทึกคำแปล", true);
        return;
      }
      continue;
    }
    for (const { key, read, initial } of localizedControls) {
      const value = read();
      if (!entry[lang] || JSON.stringify(value) !== initial) changes[lang][key] = value;
    }
    if (order && entry[lang]?.data[order] !== sharedPosition) changes[lang][order] = sharedPosition;
  }
  if (targetLanguages.length === 2) {
    if (entry.en?.data.translationId !== refs.th.id) changes.en.translationId = refs.th.id;
    if (entry.th?.data.translationId !== refs.en.id) changes.th.translationId = refs.en.id;
  }
  if (!targetLanguages.some(lang => Object.keys(changes[lang]).length)) {
    report("ไม่มีการแก้ไขให้บันทึก");
    return;
  }

  void perform(async () => {
    report("กำลังบันทึก…");
    await runTransaction(db, async transaction => {
      const snapshots = await Promise.all(targetLanguages.map(lang => transaction.get(refs[lang])));
      snapshots.forEach((snapshot, index) => {
        const lang = targetLanguages[index];
        if (snapshot.exists() !== Boolean(entry[lang]) ||
            snapshot.data()?.translationId !== entry[lang]?.data.translationId) {
          throw new Error("Translation changed");
        }
        // A legacy reference to another item must not be overwritten.
        const oldLink = snapshot.data()?.translationId;
        const other = lang === "en" ? "th" : "en";
        if (targetLanguages.length === 2 && oldLink && oldLink !== refs[other].id) {
          throw new Error("Translation already linked");
        }
        if (!Object.keys(changes[lang]).length) return;
        if (snapshot.exists()) transaction.update(refs[lang], changes[lang]);
        else transaction.set(refs[lang], changes[lang]);
      });
    });
    await refreshAfterWrite(targetLanguages.length === 2 ? "บันทึกทั้งไทยและอังกฤษแล้ว" : "บันทึกแล้ว");
  }, "บันทึกไม่สำเร็จ หากมีการจับคู่จากอีกหน้าต่าง ให้โหลดรายการใหม่แล้วลองอีกครั้ง");
}

byId("remove").onclick = () => {
  if (busy || !editing?.entry || editing.entry.joining) return;
  const { entry } = editing;
  const documents = [entry.en, entry.th].filter(Boolean);
  const message = documents.length === 2 ? "ลบรายการนี้ทั้งไทยและอังกฤษหรือไม่?" : "ลบรายการนี้จาก Portfolio หรือไม่?";
  if (!documents.length || !window.confirm(message)) return;
  void perform(async () => {
    report("กำลังลบรายการ…");
    await runTransaction(db, async transaction => {
      const snapshots = await Promise.all(documents.map(record => transaction.get(record.ref)));
      if (snapshots.some((snapshot, index) => snapshot.data()?.translationId !== documents[index].data.translationId)) {
        throw new Error("Translation changed");
      }
      documents.forEach(record => transaction.delete(record.ref));
    });
    await refreshAfterWrite("ลบรายการแล้ว");
  }, "ลบรายการไม่สำเร็จ กรุณาโหลดรายการใหม่แล้วลองอีกครั้ง");
};

loginForm.addEventListener("submit", event => {
  event.preventDefault();
  const { email, password } = loginForm.elements;
  void perform(async () => {
    report("กำลังเข้าสู่ระบบ…");
    await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    password.value = "";
  }, "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบอีเมลและรหัสผ่าน");
});

byId("logout").onclick = () => {
  if (!discardChanges()) return;
  void perform(() => signOut(auth), "ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง");
};

onAuthStateChanged(auth, async user => {
  closeEditor();
  byId("login").hidden = Boolean(user);
  byId("session").hidden = true;
  byId("workspace").hidden = true;
  byId("account").textContent = user?.email || "";
  report(user ? "กำลังตรวจสอบสิทธิ์ผู้ดูแล…" : "");
  if (!user) return;
  try {
    const role = await getDocFromServer(doc(db, "portfolioAdmins", user.uid));
    if (auth.currentUser?.uid !== user.uid) return;
    if (!role.exists()) {
      report("บัญชีนี้ยังไม่ได้รับสิทธิ์ผู้ดูแล", true);
      return;
    }
    section = "profile";
    await loadSection();
    if (auth.currentUser?.uid === user.uid) byId("workspace").hidden = false;
  } catch {
    if (auth.currentUser?.uid === user.uid) report("โหลดสิทธิ์หรือข้อมูลไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและ Firestore Security Rules", true);
  } finally {
    if (auth.currentUser?.uid === user.uid) byId("session").hidden = false;
  }
});

window.addEventListener("beforeunload", event => {
  if (!editing || !dirty()) return;
  event.preventDefault();
  event.returnValue = "";
});
