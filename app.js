import * as webllm from "https://esm.run/@mlc-ai/web-llm";

// 1. Initialize Offline AI (Llama 3.2 1B - perfect for mobile)
const selectedModel = "Llama-3.2-1B-Instruct-q4f16_1-MLC";
const engine = new webllm.MLCEngine();
let chatHistory = [];

// System prompt to force beginner German + English translation
const systemPrompt = `You are a friendly German tutor for a total beginner. 
Rules: 
1. Reply in simple A1 German (max 10 words). 
2. ALWAYS end your reply with the English translation in brackets like this: (English translation here). 
3. Ask a simple follow-up question.`;

engine.setInitProgressHook((report) => {
    document.getElementById('status').innerText = report.text;
});

async function loadAI() {
    await engine.reload(selectedModel);
    document.getElementById('status').innerText = "AI Ready! (Offline)";
    chatHistory.push({ role: "system", content: systemPrompt });
    addBotMessage("Hallo! Ich bin dein Lehrer. Wie geht es dir? (Hello! I am your teacher. How are you?)");
}
loadAI();

// 2. Chat Logic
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

    // Stream response from offline AI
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
    addBotMessage(fullReply);
    document.getElementById('status').innerText = "AI Ready! (Offline)";
}

// 3. UI Helpers
function addUserMessage(text) {
    const div = document.createElement('div');
    div.className = 'message user';
    div.innerText = text;
    document.getElementById('chat-box').appendChild(div);
    scrollToBottom();
}

function addBotMessage(text) {
    const div = document.createElement('div');
    div.className = 'message bot';
    
    // Parse German and English
    const match = text.match(/^(.*?)\s*\((.*?)\)\s*$/);
    let german = text, english = "";
    if (match) { german = match[1].trim(); english = match[2].trim(); }

    div.innerHTML = `
        ${german}
        ${english ? `<span class="translation">${english}</span>` : ''}
        <div class="audio-btns">
            <button onclick="speakText('${german.replace(/'/g, "\\'")}', 'de-DE')">🔊 DE</button>
            ${english ? `<button onclick="speakText('${english.replace(/'/g, "\\'")}', 'en-US')">🔊 EN</button>` : ''}
        </div>
    `;
    document.getElementById('chat-box').appendChild(div);
    scrollToBottom();
    speakText(german, 'de-DE'); // Auto-read German
}

function scrollToBottom() {
    const box = document.getElementById('chat-box');
    box.scrollTop = box.scrollHeight;
}

// 4. Offline Text-to-Speech (Uses phone's built-in offline voices)
window.speakText = function(text, lang) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.9; // Slightly slower for beginners
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
}

// 5. Speech-to-Text (Uses phone's built-in offline dictation)
document.getElementById('mic-btn').addEventListener('click', () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert("Speech recognition not supported in this browser."); return; }
    
    const recognition = new SpeechRecognition();
    recognition.lang = 'de-DE'; // Set to German
    recognition.interimResults = false;
    
    recognition.onresult = (event) => {
        document.getElementById('user-input').value = event.results[0][0].transcript;
    };
    recognition.start();
});
