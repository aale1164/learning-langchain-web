"use strict";
const $ = (id) => document.getElementById(id);
const modes = {
  explain: ["شرح", "خلنا نشرحها", "الموضوع", "وش الفكرة اللي تبي تفهمها؟", "الفرق بين السؤال وقالب السؤال", "اشرح لي الفرق بين السؤال وقالب السؤال مع مثال بسيط."],
  summary: ["تلخيص", "أهم النقاط فقط", "النص", "ألصق الفقرة اللي تبي تلخصها.", "فقرة قصيرة عن تقسيم النص", "تقسيم النص يحول المستند الطويل إلى أجزاء قصيرة. يسهل هذا استرجاع الفقرة المرتبطة بالسؤال. تقسيم النص لا يضمن إجابة صحيحة، لذلك راجع المصدر."],
  quiz: ["اختبار", "اختبر فهمك", "موضوع الاختبار", "اكتب الفكرة اللي تبي تختبر نفسك فيها.", "متى يفيد تقسيم النص؟", "أنشئ سؤال اختيار من متعدد عن سبب تقسيم المستندات قبل استرجاعها."],
  chat: ["محادثة", "نكمل من نفس السؤال", "رسالتك", "اسأل، وبعدها تقدر تقول: أعطني مثال ثاني.", "ابدأ بسؤال عن التلخيص", "اشرح لي التلخيص الدراسي، وعطني مثال بجملة وحدة."],
};
const empty = $("output").firstElementChild.cloneNode(true);
const tabs = [...document.querySelectorAll("[data-mode]")];
const turns = [];
const drafts = Object.create(null);
const cache = Object.create(null);
let mode = "explain";
let busy = false;
let copyValue = "";
const apiBase = document.querySelector('meta[name="learning-api-origin"]')?.content || "";
let accessCode = "";
let sessionId = "";
const pending = document.querySelector('meta[name="learning-deployment"]')?.content === "pending";
let authorized = !apiBase && !pending;

if (apiBase) {
  sessionId = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
  $("access").hidden = false;
  $("workbench").hidden = true;
  $("history-toggle").hidden = true;
}


const node = (tag, value, className) => {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = value;
  if (className) el.className = className;
  return el;
};
async function api(path, options = {}) {
  const {headers, ...rest} = options;
  const res = await fetch(apiBase + path, apiBase ? {
    ...rest, credentials:"omit", redirect:"error", headers:{...headers,
      "Authorization":"Bearer " + accessCode, "X-Learning-Session":sessionId}
  } : {...rest, headers, credentials:"same-origin"});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : res.status === 422 ? "راجع النص وحاول مرة ثانية." : "تعذر إكمال الطلب. جرّب مرة ثانية.");
  }
  return data;
}
function count() {
  $("count").textContent = $("prompt").value.length + " / 6000";
}
function setBusy(active) {
  busy = active;
  [$("send"), $("clear"), $("example"), $("clear-history"), ...tabs].forEach(b => b.disabled = active);
  $("prompt").readOnly = active;
  $("output").setAttribute("aria-busy", String(active));
}
function plain(value) {
  const p = node("div", value, "answer");
  p.dir = "auto";
  return p;
}
function quiz(data) {
  const question = node("h3", data.question);
  question.dir = "auto";
  const options = node("div", undefined, "choices");
  const feedback = node("p", "", "quiz-feedback");
  feedback.setAttribute("role", "status");
  const choices = {};
  for (const letter of ["A","B","C","D"]) {
    const b = node("button", undefined, "choice");
    b.type = "button";
    const label = node("b", letter);
    label.dir = "ltr";
    const value = node("span", data["option_" + letter.toLowerCase()]);
    value.dir = "auto";
    b.append(label, value);
    b.addEventListener("click", () => {
      for (const choice of Object.values(choices)) choice.disabled = true;
      choices[data.correct_answer].classList.add("good");
      if (letter !== data.correct_answer) b.classList.add("bad");
      feedback.textContent = (letter === data.correct_answer ? "إجابة صحيحة. " : "الإجابة الصحيحة: " + data.correct_answer + ". ") + data.explanation;
    });
    choices[letter] = b;
    options.append(b);
  }
  $("output").append(question, options, feedback);
}
function render() {
  const el = $("output");
  el.replaceChildren();
  copyValue = "";
  if (mode === "chat" && turns.length) {
    for (const turn of turns) {
      const entry = node("div", undefined, "turn");
      entry.append(node("b", "أنت"), plain(turn.question), node("b", "المساعد"), plain(turn.answer));
      el.append(entry);
    }
    copyValue = turns.at(-1).answer;
  } else if (cache[mode] && mode === "quiz") {
    quiz(cache.quiz);
  } else if (cache[mode]) {
    copyValue = cache[mode];
    el.append(plain(copyValue));
  } else {
    el.append(empty.cloneNode(true));
  }
  $("copy").hidden = !copyValue;
}
function select(next) {
  drafts[mode] = $("prompt").value;
  mode = next;
  const [name, title, label, hint, short] = modes[mode];
  tabs.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  $("compose-head").textContent = title;
  $("prompt-label").textContent = label;
  $("prompt").placeholder = hint;
  $("prompt").value = drafts[mode] || "";
  $("example").textContent = short;
  $("send").firstChild.textContent = "شغّل " + name + " ";
  $("notice").textContent = "";
  count();
  render();
}
async function refreshHistory() {
  const list = $("history-items");
  try {
    const data = await api("/api/history");
    list.replaceChildren(...(data.items.length ? data.items.map(row => {
      const item = node("li");
      const title = node("bdi", row.title);
      item.append(document.createTextNode(modes[row.mode][0] + ": "), title);
      return item;
    }) : [node("li", "ما فيه عمليات محفوظة.")]));
  } catch (e) {
    list.replaceChildren(node("li", e.message));
  }
}
tabs.forEach(b => b.addEventListener("click", () => select(b.dataset.mode)));
$("prompt").addEventListener("input", count);
$("prompt").addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !busy) $("form").requestSubmit();
});
$("clear").addEventListener("click", () => {
  $("prompt").value = "";
  $("prompt").focus();
  count();
});
$("example").addEventListener("click", () => {
  $("prompt").value = modes[mode][5];
  $("prompt").focus();
  count();
});
$("history-toggle").addEventListener("click", () => {
  const opening = $("history").hidden;
  $("history").hidden = !opening;
  $("history-toggle").setAttribute("aria-expanded", String(opening));
  if (opening) void refreshHistory();
});
$("clear-history").addEventListener("click", async () => {
  if (!window.confirm("تمسح السجل وذاكرة المحادثة لهذا المتصفح؟")) return;
  setBusy(true);
  try {
    await api("/api/history", {method: "DELETE"});
    turns.length = 0;
    Object.keys(cache).forEach(key => delete cache[key]);
    render();
    await refreshHistory();
  } catch (e) {
    $("history-items").replaceChildren(node("li", e.message));
  } finally {
    setBusy(false);
  }
});
$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(copyValue);
    $("notice").textContent = "تم النسخ.";
  } catch {
    $("notice").textContent = "ما قدرنا ننسخ تلقائي. حدد النص وانسخه يدويًا.";
  }
});
$("form").addEventListener("submit", async e => {
  e.preventDefault();
  if (busy || !authorized) return;
  const input = $("prompt").value.trim();
  if (!input) {
    $("notice").textContent = "اكتب موضوع أو نص أول.";
    return;
  }
  setBusy(true);
  $("notice").textContent = "جاري إنشاء النتيجة…";
  try {
    const data = await api("/api/run", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({mode,content:input})});
    if (mode === "chat") {
      turns.push({question:input, answer:data.result});
      if (turns.length > 20) turns.shift();
      $("prompt").value = "";
      count();
    } else {
      cache[mode] = data.result;
    }
    render();
    $("notice").textContent = "النتيجة جاهزة.";
    if (!$("history").hidden) void refreshHistory();
  } catch (e) {
    $("notice").textContent = e.message;
  } finally {
    setBusy(false);
  }
});
select(mode);
async function setStatus() {
  const {configured} = await api("/api/status");
  $("connection").hidden = configured;
  $("connection").textContent = configured ? "" : "بانتظار إعداد الاتصال بالنموذج.";
}
if (pending) {
  // The backend is not deployed yet; make no network requests.
} else if (!apiBase) {
  setStatus().catch(() => {
    $("connection").hidden = false;
    $("connection").textContent = "تعذر التحقق من الاتصال بالنموذج.";
  });
} else {
  $("access-form").addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("access-code");
    const code = input.value.trim();
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) {
      $("access-notice").textContent = "تأكد من رمز التجربة.";
      return;
    }
    $("access-submit").disabled = true;
    accessCode = code;
    $("access-notice").textContent = "جاري الاتصال بالخادم…";
    try {
      await setStatus();
      authorized = true;
      input.value = "";
      $("access").hidden = true;
      $("workbench").hidden = false;
      $("history-toggle").hidden = false;
      $("prompt").focus();
    } catch (e) {
      accessCode = "";
      $("access-notice").textContent = e instanceof TypeError ? "ما قدرنا نتصل بالخادم. إذا كان خامل، جرّب بعد دقيقة." : e.message;
    } finally {
      $("access-submit").disabled = false;
    }
  });
}
