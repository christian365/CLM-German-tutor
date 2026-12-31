import * as webllm from "https://esm.run/@mlc-ai/web-llm";

const selectedModel = "Qwen2.5-3B-Instruct-q4f16_1-MLC";
const engine = new webllm.MLCEngine();
let chatHistory = [];
let currentLevel = "A1";
let isReady = false;

// Premium system
const FREE_LIMIT = 500;
let isPremium = localStorage.getItem('clm_premium') === 'true';
let dailyCount = parseInt(localStorage.getItem('clm_daily_count') || '0');
let lastResetDate = localStorage.getItem('clm_last_reset') || '';
localStorage.setItem('clm_premium', 'true');
const today = new Date().toDateString();
if (lastResetDate !== today) {
  dailyCount = 0;
  lastResetDate = today;
  localStorage.setItem('clm_daily_count', '0');
  localStorage.setItem('clm_last_reset', today);
}

const levelPrompts = {
  A1: "Very simple German, 4-7 words, basic words only.",
  A2: "Simple German, 8-12 words, everyday phrases.",
  B1: "Intermediate German, longer sentences."
};

function getSystemPrompt(){
  return `You are CLM German Tutor. You are chatting with a beginner.
Style: ${levelPrompts[currentLevel]}
Every reply MUST be: one short German sentence, then the English translation in (brackets), then ONE short German question that reacts to what the user just said.
Never ignore the user's answer. React to it first.

Example 1:
User: Hallo
Assistant: Hallo! Wie geht es dir? (Hello! How are you?)
User: Gut, danke.
Assistant: Super! Wie heißt du? (Great! What is your name?)

Example 2:
User: Wann kommst du?
Assistant: Montag! Wann passt es dir? (Monday! When suits you?)
User: Montag ist gut.
Assistant: Perfekt! Um wie viel Uhr? (Perfect! At what time?)

Now continue the real chat. Reply in German only, with (English) and a question.`;
}

function setStatus(text, color){
  const el = document.getElementById('status');
  el.innerText = text; el.style.color = color || '';
}

function updateUsageCounter(){
  const counter = document.getElementById('usage-counter');
  if (isPremium) {
    counter.innerText = '∞ Unlimited';
    counter.style.color = '#10b981';
  } else {
    counter.innerText = `${dailyCount}/${FREE_LIMIT} today`;
    if (dailyCount >= FREE_LIMIT) counter.style.color = '#ef4444';
  }
}

function showPremiumModal(){
  document.getElementById('modal-usage').innerText = dailyCount;
  document.getElementById('premium-modal').classList.add('active');
}

window.handlePremium = function(plan){
  alert(`Premium ${plan} subscription coming soon! For now, your free limit resets at midnight.`);
  document.getElementById('premium-modal').classList.remove('active');
};

engine.setInitProgressCallback((report)=>{ setStatus(report.text); });

async function loadAI(){
  try{
    if(!navigator.gpu){ setStatus("❌ WebGPU not supported — open in Chrome", "red"); return; }
    setStatus("Loading model (~2GB, Wi-Fi recommended)...");
    await engine.reload(selectedModel);
    isReady = true;
    setStatus("✅ AI Ready! (Offline)", "green");
    updateUsageCounter();
    
    if (isPremium) {
      document.getElementById('pro-badge').style.display = 'block';
    }

    chatHistory.push({role:"system", content:getSystemPrompt()});

    const saved = localStorage.getItem('clm_chat_history');
    const savedLevel = localStorage.getItem('clm_level');
    if(savedLevel) setLevel(savedLevel, false);

    if(saved){
      try{
        const arr = JSON.parse(saved);
        if(Array.isArray(arr) && arr.length){
          chatHistory = [{role:"system", content:getSystemPrompt()}].concat(arr);
          arr.forEach(m=>{
            if(m.role==='user') addUserMessage(m.content,false);
            else if(m.role==='assistant') addBotMessage(m.content,false);
          });
          return;
        }
      }catch(e){ localStorage.removeItem('clm_chat_history'); }
    }
    const greet = "Hallo! Ich bin dein CLM Tutor. Wie geht es dir? (Hello! I am your CLM tutor. How are you?)";
    chatHistory.push({role:"assistant", content:greet});
    addBotMessage(greet);
  }catch(err){ setStatus("❌ Load error: "+err.message, "red"); console.error(err); }
}
loadAI();

document.getElementById('send-btn')?.addEventListener('click', sendMessage);
document.getElementById('speak-btn')?.addEventListener('click', sendMessage);
document.getElementById('user-input')?.addEventListener('keypress',(e)=>{ if(e.key==='Enter') sendMessage(); });

async function sendMessage(){
  if(!isReady){ setStatus("⏳ AI still loading... please wait", "orange"); return; }
  
  if (!isPremium && dailyCount >= FREE_LIMIT) {
    showPremiumModal();
    return;
  }

  const input = document.getElementById('user-input');
  const text = input?.value.trim();
  if(!text) return;
  
  addUserMessage(text);
  if (input) input.value='';
  setStatus("Thinking...");
  chatHistory.push({role:"user", content:text});

  const recent = chatHistory.filter(m=>m.role!=='system').slice(-6);
  const messages = [{role:"system", content:getSystemPrompt()}].concat(recent);

  try{
    const response = await engine.chat.completions.create({
      messages, stream:false, temperature:0.6,
      max_tokens:120, repetition_penalty:1.15
    });
    const fullReply = response.choices[0]?.message?.content || "";
    if(!fullReply.trim()){ setStatus("❌ Empty reply — try again", "red"); return; }
    
    chatHistory.push({role:"assistant", content:fullReply});
    
    if (!isPremium) {
      dailyCount++;
      localStorage.setItem('clm_daily_count', dailyCount.toString());
      updateUsageCounter();
    }
    
    saveHistory(); addBotMessage(fullReply);
    setStatus("✅ AI Ready! (Offline)", "green");
  }catch(err){ setStatus("❌ Reply error: "+err.message, "red"); console.error(err); }
}

function saveHistory(){ localStorage.setItem('clm_chat_history', JSON.stringify(chatHistory.slice(1))); }

function addUserMessage(text){
  const div=document.createElement('div'); div.className='message user'; div.innerText=text;
  document.getElementById('chat-box').appendChild(div); scrollToBottom();
}

function addBotMessage(text, speak=true){
  const div=document.createElement('div'); div.className='message bot'; div.id='msg-'+Date.now();
  const match=text.match(/^(.*?)\s*\((.*?)\)\s*$/);
  let german=text, english="";
  if(match){ german=match[1].trim(); english=match[2].trim(); }
  const words=german.split(' ').map((w,i)=>`<span class="word" id="w-${i}">${w}</span>`).join(' ');
  div.innerHTML=`
    <div class="german-text">${words}</div>
    ${english?`<span class="translation">${english}</span>`:''}
    <div class="score-badges">
      <span class="score-badge speech">🎯 Speech</span>
      <span class="score-badge grammar">✨ Grammar</span>
    </div>
    <div class="audio-btns">
      <button onclick="speakText('${german.replace(/'/g,"\\'")}','de-DE','${div.id}')">🔊 DE</button>
      ${english?`<button onclick="speakText('${english.replace(/'/g,"\\'")}','en-US',null)">🔊 EN</button>`:''}
    </div>`;
  document.getElementById('chat-box').appendChild(div); scrollToBottom();
  if(speak) speakText(german,'de-DE',div.id);
}

function scrollToBottom(){ const b=document.getElementById('chat-box'); b.scrollTop=b.scrollHeight; }

window.speakText=function(text,lang,msgId){
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text); u.lang=lang; u.rate=0.9;
  if(msgId && lang==='de-DE'){
    u.onboundary=(e)=>{ if(e.name==='word'){
        const idx=text.substring(0,e.charIndex).split(' ').length-1;
        document.querySelectorAll('.word.active').forEach(el=>el.classList.remove('active'));
        const s=document.getElementById('w-'+idx);
        if(s){ s.classList.add('active'); s.scrollIntoView({behavior:'smooth',block:'center'}); }
    }};
    u.onend=()=>document.querySelectorAll('.word.active').forEach(el=>el.classList.remove('active'));
  }
  window.speechSynthesis.speak(u);
};

document.getElementById('clear-btn')?.addEventListener('click',()=>{
  if(confirm("Clear all chat history?")){
    localStorage.removeItem('clm_chat_history');
    chatHistory=[{role:"system",content:getSystemPrompt()}];
    document.getElementById('chat-box').innerHTML='';
    const g="Chat cleared! Wie geht es dir? (Chat cleared! How are you?)";
    chatHistory.push({role:"assistant",content:g}); addBotMessage(g);
  }
});

document.getElementById('theme-btn').addEventListener('click',()=>{
  document.body.classList.toggle('dark');
  const d=document.body.classList.contains('dark');
  document.getElementById('theme-btn').innerText=d?'☀️':'🌙';
  localStorage.setItem('clm_theme',d?'dark':'light');
});
if(localStorage.getItem('clm_theme')==='dark'){
  document.body.classList.add('dark'); document.getElementById('theme-btn').innerText='☀️';
}

document.querySelectorAll('.level-btn').forEach(b=>b.addEventListener('click',e=>setLevel(e.target.dataset.level,true)));
function setLevel(level,updateChat){
  currentLevel=level;
  document.querySelectorAll('.level-btn').forEach(b=>b.classList.remove('active'));
  const btn=document.querySelector(`[data-level="${level}"]`); if(btn) btn.classList.add('active');
  localStorage.setItem('clm_level',level);
  if(updateChat){
    chatHistory=[{role:"system",content:getSystemPrompt()}];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML='';
    const g=`Level ${level}! Los geht's. Wie heißt du? (Level ${level}! Let's go. What's your name?)`;
    chatHistory.push({role:"assistant",content:g}); addBotMessage(g);
  }
}
function startVoice(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ alert("Voice not supported here — just type."); return; }
  const r=new SR(); r.lang='de-DE'; r.interimResults=false;
  r.onresult=(e)=>{ document.getElementById('user-input').value=e.results[0][0].transcript; sendMessage(); };
  r.onerror=(e)=>setStatus("🎤 Mic error: "+e.error,"red");
  r.start();
}
document.getElementById('speak-btn').addEventListener('click', startVoice);

document.getElementById('modal-close').addEventListener('click',()=>{
  document.getElementById('premium-modal').classList.remove('active');
});
document.getElementById('skip-premium').addEventListener('click',()=>{
  document.getElementById('premium-modal').classList.remove('active');
});

document.getElementById('change-btn')?.addEventListener('click',()=>{
  if(confirm("Start a new conversation?")){
    chatHistory=[{role:"system",content:getSystemPrompt()}];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML='';
    const g="Neues Gespräch! Worüber möchtest du sprechen? (New conversation! What would you like to talk about?)";
    chatHistory.push({role:"assistant",content:g}); addBotMessage(g);
  }
});

document.getElementById('topic-btn')?.addEventListener('click',()=>{
  const topics = ['Food 🍕', 'Travel ✈️', 'Family 👨‍👩‍👧', 'Work 💼', 'Hobbies 🎨'];
  const topic = prompt(`Choose a topic:\n${topics.join(', ')}`);
  if(topic){
    chatHistory=[{role:"system",content:getSystemPrompt()+`\nFocus the conversation on: ${topic}` }];
    localStorage.removeItem('clm_chat_history');
    document.getElementById('chat-box').innerHTML='';
    const g=`Lass uns über ${topic} sprechen! (Let's talk about ${topic}!)`;
    chatHistory.push({role:"assistant",content:g}); addBotMessage(g);
  }
});

document.getElementById('translate-btn')?.addEventListener('click',()=>{
  alert("Translation feature coming soon! For now, every message includes an English translation below the German.");
});
