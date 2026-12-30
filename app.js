import * as webllm from "https://esm.run/@mlc-ai/web-llm";

// --- CONFIGURATION ---
// To switch back to the smart 1.2GB model later, change the line below to: "Llama-3.2-1B-Instruct-q4f16_1-MLC"
const selectedModel = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC"; 
const engine = new webllm.MLCEngine();
let chatHistory = [];
let currentLevel = "A1";

const levelPrompts = {
    A1: "Reply in VERY simple German (A1 level). Max 5-8 words. Use only basic vocabulary like 'Hallo', 'Danke', 'Ja'.",
    A2: "Reply in simple German (A2 level). Max 10-12 words. Use common everyday phrases.",
    B1: "Reply in intermediate German (B1 level). You can use longer sentences and more complex grammar."
};

function getSystemPrompt() {
    return `You are CLM German Tutor, a friendly AI for a total beginner.
Rules:
1. ${levelPrompts[currentLevel]}
2. ALWAYS end your reply with the English translation in brackets like this: (English translation here).
3. Ask a simple follow-up question to keep the chat going.`;
}

// --- INITIALIZATION ---
engine.setInitProgressHook((report) => {
    document.getElementById('status').innerText = report.text;
});

async function loadAI() {
    // Load saved history
    const saved = localStorage.getItem('clm_chat_history');
    const savedLevel = localStorage.getItem('clm_level');
    if (savedLevel) setLevel(savedLevel, false);
    
    await engine.reload(selectedModel);
    document.getElementById('status').innerText = "AI Ready! (Offline)";
    
    chatHistory.push({ role: "system", content: getSystemPrompt() });

    if (saved && JSON.parse(saved).length > 0) {
        chatHistory = JSON.parse(saved);
        // Re-render history
        chatHistory.forEach(msg => {
            if (msg.role === 'user') addUserMessage(msg.content, false);
            else if (msg.role === 'assistant') addBotMessage(msg.content, false);
        });
    } else {
        addBotMessage("Willkommen bei CLM German Tutor! Wie geht es dir? (Welcome to CLM German Tutor! How are you?)");
    }
}
loadAI();

// --- CHAT LOGIC ---
document.getElementById('send-btn').addEventListener('click', sendMessage);
document.getElementById('user-input').addEventListener('keypress', (e) => { if(e.key === 'Enter') sendMessage(); });

async function sendMessage() {
    const input = document.getElementById('user-input');
    const text = input.value.trim();
    if (!text) return;

    addUserMessage(text);
    input.value = '';
    document.getElementById('status').innerText = "Thinking...";

    chatHistory.push({ role: "user", content: text });

    const completion = await engine.chat.completions.create({
        messages: chatHistory,
        stream: true,
        temperature: 0.7
    });

    let fullReply = "";
    for await (const chunk of completion) {
        fullReply += chunk.choices[0]?.delta?.content || "";
    }

    chatHistory.push({ role: "assistant", content: fullReply });
    saveHistory();
    addBotMessage(fullReply);
    document.getElementById('status').innerText = "AI Ready! (Offline)";
}

function saveHistory() {
    localStorage.setItem('clm_chat_history', JSON.stringify(chatHistory));
}

// --- UI HELPERS ---
function addUserMessage(text, save = true) {
    const div = document.createElement('div');
    div.className = 'message user';
    div.innerText = text;
    document.getElementById('chat-box').appendChild(div);
    scrollToBottom();
}

function addBotMessage(text, speak = true) {
    const div = document.createElement('div');
    div.className = 'message bot';
    div.id = 'msg-' + Date.now();

    const match = text.match(/^(.*?)\s*\((.*?)\)\s*$/);
    let german = text, english = "";
    if (match) { german = match[1].trim(); english = match[2].trim(); }

    // Prepare text for Karaoke (wrap words in spans)
    const germanWords = german.split(' ').map((word, i) => `<span class="word" id="w-${i}">${word}</span>`).join(' ');

    div.innerHTML = `
        <div class="german-text">${germanWords}</div>
        ${english ? `<span class="translation">${english}</span>` : ''}
        <div class="audio-btns">
            <button onclick="speakText('${german.replace(/'/g, "\\'")}', 'de-DE', '${div.id}')">🔊 DE</button>
            ${english ? `<button onclick="speakText('${english.replace(/'/g, "\\'")}', 'en-US', null)">🔊 EN</button>` : ''}
        </div>
    `;
    document.getElementById('chat-box').appendChild(div);
    scrollToBottom();
    if (speak) speakText(german, 'de-DE', div.id);
}

function scrollToBottom() {
    const box = document.getElementById('chat-box');
    box.scrollTop = box.scrollHeight;
}

// --- KARAOKE TTS ---
window.speakText = function(text, lang, msgId) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.9;

    // Karaoke Logic
    if (msgId && lang === 'de-DE') {
        utterance.onboundary = (event) => {
            if (event.name === 'word') {
                // Calculate which word index based on character position
                const textUpToCursor = text.substring(0, event.charIndex);
                const wordIndex = textUpToCursor.split(' ').length - 1;
                
                // Remove old highlights
                document.querySelectorAll('.word.active').forEach(el => el.classList.remove('active'));
                
                // Highlight new word
                const wordSpan = document.getElementById(`w-${wordIndex}`);
                if (wordSpan) {
                    wordSpan.classList.add('active');
                    wordSpan.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }
        };
        utterance.onend = () => {
            document.querySelectorAll('.word.active').forEach(el => el.classList.remove('active'));
        };
    }

    window.speechSynthesis.speak(utterance);
}

// --- CONTROLS ---
document.getElementById('clear-btn').addEventListener('click', () => {
    if(confirm("Clear all chat history?")) {
        localStorage.removeItem('clm_chat_history');
        chatHistory = [{ role: "system", content: getSystemPrompt() }];
        document.getElementById('chat-box').innerHTML = '';
        addBotMessage("Chat cleared! Wie geht es dir? (Chat cleared! How are you?)");
    }
});

document.getElementById('theme-btn').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    const isDark = document.body.classList.contains('dark');
    document.getElementById('theme-btn').innerText = isDark ? '☀️' : '🌙';
    localStorage.setItem('clm_theme', isDark ? 'dark' : 'light');
});

// Load saved theme
if (localStorage.getItem('clm_theme') === 'dark') {
    document.body.classList.add('dark');
    document.getElementById('theme-btn').innerText = '☀️';
}

// Level Selector
document.querySelectorAll('.level-btn').forEach(btn => {
    btn.addEventListener('click', (e) => setLevel(e.target.dataset.level, true));
});

function setLevel(level, updateChat) {
    currentLevel = level;
    document.querySelectorAll('.level-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`[data-level="${level}"]`).classList.add('active');
    localStorage.setItem('clm_level', level);
    
    if (updateChat) {
        chatHistory = [{ role: "system", content: getSystemPrompt() }];
        document.getElementById('chat-box').innerHTML = '';
        addBotMessage(`Level changed to ${level}! Let's practice. (Level changed to ${level}! Let's practice.)`);
    }
}

// --- MIC INPUT ---
document.getElementById('mic-btn').addEventListener('click', () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert("Speech recognition not supported."); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = 'de-DE';
    recognition.onresult = (event) => {
        document.getElementById('user-input').value = event.results[0][0].transcript;
    };
    recognition.start();
});
