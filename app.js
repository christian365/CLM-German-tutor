import * as webllm from "https://esm.run/@mlc-ai/web-llm";

// 0.5B Model - optimized for 4GB RAM phones
const selectedModel = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
const engine = new webllm.MLCEngine();
let chatHistory = [];
let currentLevel = "A1";
let currentTopic = "";
let isReady = false;
let isGenerating = false;
let lastBotGerman = "";
let lastBotTranslationEl = null;

// Premium System
const FREE_LIMIT = 500;
let isPremium = localStorage.getItem('clm_premium') === 'true';
let dailyCount = parseInt(localStorage.getItem('clm_daily_count') || '0', 10);
let lastResetDate = localStorage.getItem('clm_last_reset') || '';

const today = new Date().toDateString();
if (lastResetDate !== today) {
  dailyCount = 0;
  lastResetDate = today;
  localStorage.setItem('clm_daily_count', '0');
  localStorage.setItem('clm_last_reset', today);
}

// --- YOUR LICENSE KEYS ---
const validLicenseKeys = [
  "CLM-TEST-KEY-123",
  "CLM-FOUNDER-001"
];

const levelPrompts = {
  A1: "Very simple German, 4-7 words, basic words only.",
  A2: "Simple German, 8-12 words, everyday phrases.",
  B1: "Intermediate German, longer sentences."
};

const fallbackPrompts = [
  "DE: Schön! Wo wohnst du?\nEN: Nice! Where do you live?",
  "DE: Verstehe! Was machst du gern?\nEN: I see! What do you like to do?",
  "DE: Prima! Hast du Geschwister?\nEN: Great! Do you have siblings?",
  "DE: Super! Was isst du gern?\nEN: Awesome! What do you like to eat?",
  "DE: Gut! Wann stehst du auf?\nEN: Good! When do you wake up?"
];
let fallbackIdx = 0;

function getSystemPrompt() {
  const topicPart = currentTopic ? ` Topic: ${currentTopic}.` : "";
  return `German tutor (${currentLevel}: ${levelPrompts[currentLevel]}).${topicPart} Stay on topic and ask ONE short NEW question. Format:
DE: <short German>
EN: <short English>`;
}

function buildUserContext(text) {
  const trimmed = (text || '').trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const topicNote = currentTopic ? ` [Topic: ${currentTopic}]` : "";
  const shortNote = wordCount <= 2 ? " (Brief reply: confirm briefly and ask one simple next question.)" : "";
  return `[${currentLevel}${topicNote}] ${trimmed}${shortNote}`;
}

function normalizeGerman(str) {
  return (str || '')
    .toLowerCase()
    .replace(/^(de:\s*)/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getRecentAssistantGerman() {
  return chatHistory
    .filter(m => m.role === 'assistant')
    .slice(-3)
    .map(m => normalizeGerman(parseBilingualReply(m.content).german));
}

function parseBilingualReply(rawText) {
  const cleaned = (rawText || '').trim();

  const deMatch = cleaned.match(/DE:\s*([\s\S]*?)(?=\n\s*EN:|$)/i);
  const enMatch = cleaned.match(/EN:\s*([\s\S]*?)$/i);
  if (deMatch && enMatch && deMatch[1].trim() && enMatch[1].trim()) {
    return {
      german: deMatch[1].replace(/^["']|["']$/g, '').trim(),
      english: enMatch[1].replace(/^["']|["']$/g, '').trim()
    };
  }

  const parenMatch = cleaned.match(/([\s\S]*?)\(([^()]+)\)\s*$/);
  if (parenMatch && parenMatch[1].trim() && parenMatch[2].trim()) {
    return {
      german: parenMatch[1].trim(),
      english: parenMatch[2].trim()
    };
  }

  return { german: cleaned, english: '' };
}

function setStatus(text, color) {
  const el = document.getElementById('status');
  el.innerText = text;
  el.style.color = color || '';
}

function updateUsageCounter() {
  const counter = document.getElementById('usage-counter');
  if (isPremium) {
    counter.innerText = '∞ Unlimited';
    counter.style.color = '#10b981';
  } else {
    counter.innerText = `${dailyCount}/${FREE_LIMIT} today`;
    if (dailyCount >= FREE_LIMIT) counter.style.color = '#ef4444';
  }
}

const proBadge = document.getElementById('pro-badge');
function refreshBadge() {
  proBadge.textContent = isPremium ? 'PRO ✓' : 'PRO';
  proBadge.classList.toggle('premium', isPremium);
}
refreshBadge();
proBadge.addEventListener('click', showPremiumModal);

function showPremiumModal() {
  document.getElementById('premium-modal').classList.add('active');
}

window.openWhatsApp = function() {
  const message = "Hi Luke, I want to subscribe to CLM German Tutor Premium. I have sent the money via Mobile Money. Please send my License Key.";
  window.open(`https://wa.me/265992848737?text=${encodeURIComponent(message)}`, '_blank');
};

engine.setInitProgressCallback((report) => { setStatus(report.text); });

const dataModal = document.getElementById('data-modal');
const step1 = document.getElementById('step-1-buttons');
const step2 = document.getElementById('step-2-buttons');
const pausedMsg = document.getElementById('paused-message');

document.getElementById('btn-wifi').addEventListener('click', () => {
  dataModal.classList.remove('active');
  startDownload();
});
document.getElementById('btn-mobile').addEventListener('click', () => {
  step1.style.display = 'none';
  step2.style.display = 'flex';
});
document.getElementById('btn-confirm-mobile').addEventListener('click', () => {
  dataModal.classList.remove('active');
  startDownload();
});
document.getElementById('btn-cancel').addEventListener('click', () => {
  dataModal.classList.remove('active');
  pausedMsg.style.display = 'block';
  setStatus("Download Paused", "orange");
});

async function startDownload() {
  try {
    if (!navigator.gpu) { setStatus("❌ WebGPU not supported — open in Chrome", "red"); return; }
    setStatus("Loading model...");
    try { await engine.unload(); } catch (e) {}
    await engine.reload(selectedModel);
    isReady = true;
    setStatus("✅ AI Ready! (Offline)", "green");
    updateUsageCounter();
    refreshBadge();

    chatHistory.push({ role: "system", content: getSystemPrompt() });

    const saved = localStorage.getItem('clm_chat_history');
    const savedLevel = localStorage.getItem('clm_level');
    if (savedLevel) setLevel(savedLevel, false);

    if (saved) {
      try {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr) && arr.length) {
          chatHistory = [{ role: "system", content: getSystemPrompt() }].concat(arr.slice(-4));
          arr.slice(-4).forEach(m => {
            if (m.role === 'user') addUserMessage(m.content, false);
            else if (m.role === 'assistant') addBotMessage(m.content, false);
          });
          return;
        }
      } catch (e) { localStorage.removeItem('clm_chat_history'); }
    }
    const greet = "DE: Hallo! Wie geht es dir?\nEN: Hello! How are you?";
    chatHistory.push({ role: "assistant", content: greet });
    addBotMessage(greet);
  } catch (err) {
    setStatus("❌ Load error: " + err.message, "red");
    console.error(err);
  }
}

document.getElementById('user-input').addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
document.getElementById('send-btn').addEventListener('click', sendMessage);
document.getElementById('mic-btn').addEventListener('click', startVoice);

// Single fast inference call (no double-retry blocking slow GPUs)
async function tryInfer(messages, maxTokens = 65, temperature = 0.75, timeoutMs = 120000) {
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), timeoutMs));
  const response = await Promise.race([
    engine.chat.completions.create({
      messages,
      stream: false,
      temperature,
      max_tokens: maxTokens,
      repetition_penalty: 1.2
    }),
    timeout
  ]);
  return response.choices[0]?.message?.content || "";
}

async function sendMessage() {
  if (!isReady) { setStatus("⏳ AI still loading... please wait", "orange"); return; }
  if (isGenerating) { setStatus("⏳ Still replying... please wait", "orange"); return; }
  if (!isPremium && dailyCount >= FREE_LIMIT) { showPremiumModal(); return; }

  const input = document.getElementById('user-input');
  const text = input.value.trim();
  if (!text) return;

  isGenerating = true;
  addUserMessage(text);
  input.value = '';
  setStatus("Thinking...");
  chatHistory.push({ role: "user", content: text });

  // Keep context tiny for 0.5B WebGPU speed, anchored to current level/topic & brief-reply guard
  const recent = chatHistory.filter(m => m.role !== 'system').slice(-2).map((m, idx, arr) => {
    if (m.role === 'user' && idx === arr.length - 1) {
      return { role: "user", content: buildUserContext(m.content) };
    }
    return m;
  });
  const messages = [{ role: "system", content: getSystemPrompt() }].concat(recent);

  let fullReply = "";
  try {
    fullReply = await tryInfer(messages, 65, 0.75, 120000);

    // Lightweight anti-loop: swap to next starter question without running a 2nd GPU pass
    const recentGerman = getRecentAssistantGerman();
    const candidateNorm = normalizeGerman(parseBilingualReply(fullReply).german);
    if (!candidateNorm || recentGerman.includes(candidateNorm)) {
      fullReply = fallbackPrompts[fallbackIdx % fallbackPrompts.length];
      fallbackIdx++;
    }
  } catch (err) {
    if (err.message === "Timeout") {
      fullReply = fallbackPrompts[fallbackIdx % fallbackPrompts.length];
      fallbackIdx++;
      setStatus("⏱️ Slow GPU — used quick starter", "orange");
    } else if (err.message && (err.message.includes('external Instance') || err.message.includes('GPUBuffer') || err.message.includes('device'))) {
      setStatus("❌ GPU reset needed — refresh page", "red");
      console.error(err);
      isGenerating = false;
      return;
    } else {
      setStatus("❌ Reply error: " + err.message, "red");
      console.error(err);
      isGenerating = false;
      return;
    }
  } finally {
    isGenerating = false;
  }

  if (!fullReply.trim()) { setStatus("❌ Empty reply — try again", "red"); return; }

  chatHistory.push({ role: "assistant", content: fullReply });
  if (!isPremium) {
    dailyCount++;
    localStorage.setItem('clm_daily_count', dailyCount.toString());
    updateUsageCounter();
  }
  saveHistory();
  addBotMessage(fullReply);
  if (document.getElementById('status').innerText.indexOf("Slow GPU") === -1) {
    setStatus("✅ AI Ready! (Offline)", "green");
  }
}

function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert("Voice not supported here — just type."); return; }
  const r = new SR();
  r.lang = 'de-DE';
  r.interimResults = false;
  r.onresult = (e) => {
    document.getElementById('user-input').value = e.results[0][0].transcript;
    sendMessage();
  };
  r.onerror = (e) => setStatus("🎤 Mic error: " + e.error, "red");
  r.start();
}

function saveHistory() {
  const trimmed = chatHistory.slice(1).slice(-8);
  localStorage.setItem('clm_chat_history', JSON.stringify(trimmed));
}

function addUserMessage(text) {
  const div = document.createElement('div');
  div.className = 'message user';
  div.innerText = text;
  document.getElementById('chat-box').appendChild(div);
  scrollToBottom();
}

function addBotMessage(text, speak = true) {
  const div = document.createElement('div');
  const msgId = 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
  div.className = 'message bot';
  div.id = msgId;

  const { german, english } = parseBilingualReply(text);

  const germanContainer = document.createElement('div');
  germanContainer.className = 'german-text';
  german.split(/\s+/).filter(Boolean).forEach((w, i) => {
    const span = document.createElement('span');
    span.className = 'word';
    span.dataset.wordIndex = String(i);
    span.textContent = w;
    germanContainer.appendChild(span);
    germanContainer.appendChild(document.createTextNode(' '));
  });

  const translationEl = document.createElement('span');
  translationEl.className = english ? 'translation' : 'translation missing';
  translationEl.textContent = english || 'Translation unavailable — tap Translate.';

  lastBotGerman = german;
  lastBotTranslationEl = translationEl;

  const badges = document.createElement('div');
  badges.className = 'score-badges';
  badges.innerHTML = `
    <span class="score-badge speech">🎯 Speech</span>
    <span class="score-badge grammar">✨ Grammar</span>
  `;

  const audioBtns = document.createElement('div');
  audioBtns.className = 'audio-btns';

  const deBtn = document.createElement('button');
  deBtn.type = 'button';
  deBtn.textContent = '🔊 DE';
  deBtn.addEventListener('click', () => window.speakText(german, 'de-DE', msgId));
  audioBtns.appendChild(deBtn);

  if (english) {
    const enBtn = document.createElement('button');
    enBtn.type = 'button';
    enBtn.textContent = '🔊 EN';
    enBtn.addEventListener('click', () => window.speakText(english, 'en-US', null));
    audioBtns.appendChild(enBtn);
  }

  div.append(germanContainer, translationEl, badges, audioBtns);
  document.getElementById('chat-box').appendChild(div);
  scrollToBottom();

  if (speak && german) window.speakText(german, 'de-DE', msgId);
}

function scrollToBottom() {
  const b = document.getElementById('chat-box');
  b.scrollTop = b.scrollHeight;
}

window.speakText = function(text, lang, msgId) {
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.9;
  const scope = msgId ? document.getElementById(msgId) : null;

  if (scope && lang === 'de-DE') {
    u.onboundary = (e) => {
      if (e.name === 'word') {
        const idx = text.slice(0, e.charIndex).trim().split(/\s+/).length - 1;
        scope.querySelectorAll('.word.active').forEach(el => el.classList.remove('active'));
        const target = scope.querySelector(`.word[data-word-index="${idx}"]`);
        if (target) {
          target.classList.add('active');
          target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    };
    u.onend = () => scope.querySelectorAll('.word.active').forEach(el => el.classList.remove('active'));
  }
  window.speechSynthesis.speak(u);
};

document.getElementById('theme-btn').addEventListener('click', () => {
  document.body.classList.toggle('dark');
  const d = document.body.classList.contains('dark');
  document.getElementById('theme-btn').innerText = d ? '☀️' : '🌙';
  localStorage.setItem('clm_theme', d ? 'dark' : 'light');
});
if (localStorage.getItem('clm_theme') === 'dark') {
  document.body.classList.add('dark');
  document.getElementById('theme-btn').innerText = '☀️';
}

document.querySelectorAll('.level-btn').forEach(b => b.addEventListener('click', e => setLevel(e.target.dataset.level, true)));
function setLevel(level, updateChat) {
  currentLevel = level;
  document.querySelectorAll('.level-btn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`[data-level="${level}"]`);
  if (btn) btn.classList.add('active');
  localStorage.setItem('clm_level', level);
  if (updateChat) {
    chatHistory = [{ role: "system", content: getSystemPrompt() }];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML = '';
    const g = `DE: Level ${level}! Wie heißt du?\nEN: Level ${level}! What's your name?`;
    chatHistory.push({ role: "assistant", content: g });
    addBotMessage(g);
  }
}

document.getElementById('modal-close').addEventListener('click', () => {
  document.getElementById('premium-modal').classList.remove('active');
});

document.getElementById('change-btn').addEventListener('click', () => {
  if (confirm("Start a new conversation?")) {
    currentTopic = "";
    chatHistory = [{ role: "system", content: getSystemPrompt() }];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML = '';
    const g = "DE: Neues Gespräch! Was machst du gern?\nEN: New chat! What do you like to do?";
    chatHistory.push({ role: "assistant", content: g });
    addBotMessage(g);
  }
});

document.getElementById('clear-btn').addEventListener('click', () => {
  if (confirm("Clear all chat messages?")) {
    window.speechSynthesis.cancel();
    currentTopic = "";
    chatHistory = [{ role: "system", content: getSystemPrompt() }];
    lastBotGerman = "";
    lastBotTranslationEl = null;
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML = '';
    setStatus(isReady ? "Chat cleared — ready!" : "Chat cleared", isReady ? "green" : "");
  }
});

document.getElementById('topic-btn').addEventListener('click', () => {
  const topics = ['Food 🍕', 'Travel ✈️', 'Family 👨‍👩‍👧', 'Work 💼', 'Hobbies 🎨'];
  const topic = prompt(`Choose a topic:\n${topics.join(', ')}`);
  if (topic) {
    currentTopic = topic.trim();
    chatHistory = [{ role: "system", content: getSystemPrompt() }];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML = '';
    const g = `DE: Thema ${currentTopic}! Magst du ${currentTopic}?\nEN: Topic ${currentTopic}! Do you like ${currentTopic}?`;
    chatHistory.push({ role: "assistant", content: g });
    addBotMessage(g);
  }
});

document.getElementById('translate-btn').addEventListener('click', async () => {
  if (!isReady) { setStatus("⏳ AI still loading... please wait", "orange"); return; }
  if (!lastBotGerman || !lastBotTranslationEl) return;

  setStatus("Translating...");
  try {
    const en = await tryInfer([
      { role: "system", content: "Translate German to short English only." },
      { role: "user", content: lastBotGerman }
    ], 45, 0.3, 60000);
    if (en && en.trim()) {
      lastBotTranslationEl.className = 'translation';
      lastBotTranslationEl.textContent = en.trim();
      setStatus("✅ AI Ready! (Offline)", "green");
    } else {
      setStatus("Could not translate — try again", "orange");
    }
  } catch (err) {
    setStatus("❌ Translate error: " + err.message, "red");
  }
});

document.getElementById('redeem-btn').addEventListener('click', () => {
  const inputKey = document.getElementById('license-key-input').value.trim().toUpperCase();
  if (validLicenseKeys.includes(inputKey)) {
    localStorage.setItem('clm_premium', 'true');
    alert("🎉 Premium Unlocked! Welcome to CLM Pro.");
    location.reload();
  } else {
    alert("❌ Invalid key. Please check your message from Luke.");
  }
});
