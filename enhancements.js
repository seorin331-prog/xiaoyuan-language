(() => {
  const $ = (s) => document.querySelector(s);
  const lang = () => typeof currentLang !== 'undefined' ? currentLang : 'ko';
  const lessons = {
    ko: [
      ['직원','어서 오세요. 주문하시겠어요?','欢迎光临。现在要点单吗？'],
      ['양','네, 따뜻한 라테 한 잔 주세요.','好的，请给我一杯热拿铁。'],
      ['직원','사이즈는 어떤 걸로 드릴까요?','您要什么杯型？'],
      ['양','중간 사이즈로 주세요. 우유는 오트밀크로 바꿀 수 있어요?','请给我中杯。牛奶可以换成燕麦奶吗？'],
      ['직원','물론이죠. 시럽은 넣어 드릴까요?','当然可以。需要加糖浆吗？'],
      ['양','아니요, 시럽은 빼 주세요.','不用，请不要加糖浆。'],
      ['직원','매장에서 드시나요, 가져가시나요?','您在店里喝还是打包带走？'],
      ['양','여기서 마실게요. 그리고 작은 쿠키도 하나 주세요.','我在店里喝。另外再给我一块小曲奇。'],
      ['직원','네. 모두 칠천 원입니다.','好的，一共七千韩元。'],
      ['양','카드로 계산할게요. 얼마나 기다리면 돼요?','我刷卡。大概要等多久？'],
      ['직원','오 분 정도 걸려요. 진동벨을 드릴게요.','大约五分钟。我把取餐呼叫器给您。'],
      ['양','감사합니다. 창가에 앉아 있을게요.','谢谢，我坐在窗边等。']
    ],
    en: [
      ['Barista','Hi there! What can I get started for you?','你好！想喝点什么？'],
      ['Yang','Could I have a warm latte, please?','请给我一杯热拿铁。'],
      ['Barista','Sure. What size would you like?','好的，您要什么杯型？'],
      ['Yang','A medium, please. Could I get oat milk instead?','请给我中杯。可以换成燕麦奶吗？'],
      ['Barista','Absolutely. Would you like any syrup in that?','当然可以。需要加糖浆吗？'],
      ['Yang','No syrup, thanks. And could I also get a small cookie?','不用加糖浆，谢谢。可以再来一块小曲奇吗？'],
      ['Barista','Of course. Is that for here or to go?','当然可以。您在店里喝还是打包？'],
      ['Yang','For here, please. How long will it take?','在店里喝。请问要等多久？'],
      ['Barista','About five minutes. Here is your table buzzer.','大约五分钟。这是您的取餐呼叫器。'],
      ['Yang','Thanks! I will sit by the window.','谢谢！我坐在窗边。'],
      ['Barista','Your latte and cookie will be right out.','您的拿铁和曲奇马上就好。'],
      ['Yang','Great. Have a lovely afternoon!','太好了，祝你下午愉快！']
    ]
  };

  const style = document.createElement('style');
  style.textContent = `.transcript{display:grid;gap:8px;margin-top:18px}.transcript-row{padding:11px 12px;border-radius:10px;background:#fffefa;border:1px solid #eeede7;display:grid;grid-template-columns:1fr auto;gap:3px 12px;text-align:left;width:100%}.transcript-row.active{border-color:#73927a;background:#f1f5ef}.transcript-row b{font:600 15px 'Noto Sans KR',sans-serif}.transcript-row small{font-size:10px;color:#92968e}.transcript-row i{font-style:normal;color:#52755a;grid-row:1/3;grid-column:2;align-self:center}.talk-select,.story-input,.story-select{border:1px solid #e8e7df;border-radius:9px;padding:10px 12px;background:#fffefa;color:#39433b;font:inherit}.chat-messages{height:330px;overflow-y:auto;background:#f7f6f1;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px}.bubble{max-width:85%;padding:11px 13px;border-radius:13px;font-size:13px;line-height:1.65;white-space:pre-wrap}.bubble.bot{background:white;align-self:flex-start}.bubble.user{background:#e5eee4;align-self:flex-end}.bubble small{display:block;color:#888e85;font-size:11px;margin-top:5px}.chat-form{display:flex;gap:8px;margin-top:11px;align-items:center}.chat-form input,.story-input{flex:1;min-width:0}.chat-form input{border:1px solid #e8e7df;border-radius:9px;padding:12px;background:#fffefa;font:inherit}.story-tools{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}.story-tools .wide{grid-column:1/-1}.story-result{white-space:pre-wrap;line-height:2;font-size:15px;margin-top:14px}.story-result mark{background:#f8dfa1;color:#51452d;padding:1px 3px;border-radius:4px}.warn{color:#a25c3f;font-size:11px;line-height:1.6}@media(max-width:620px){.chat-messages{height:280px}.story-tools{grid-template-columns:1fr}.story-tools .wide{grid-column:auto}}`;
  document.head.append(style);

  const nav = document.querySelector('.nav');
  const addNav = (id, icon, label) => {
    const b = document.createElement('button'); b.dataset.page = id;
    b.innerHTML = `<span class="ico">${icon}</span><span class="label">${label}</span>`;
    b.addEventListener('click', () => window.openPage(id)); nav.append(b);
  };
  addNav('talk','☏','AI 口语'); addNav('make','✎','词汇造文章');
  const baseOpenPage=window.openPage; window.openPage=function(id){baseOpenPage(id);const labels={talk:'AI 口语',make:'词汇造文章'};if(labels[id])$('#crumb').textContent=labels[id]};

  const talk = document.createElement('section'); talk.className='subpage'; talk.id='talk';
  talk.innerHTML=`<div class="eyebrow">GEMINI · SPEAKING PRACTICE</div><h1 class="page-title">AI 口语伙伴</h1><p class="page-desc">选一种语言和生活场景，用文字或语音开始练习。</p><div class="card ls-card"><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:13px"><select id="talkLang" class="talk-select"><option value="ko">한국어 · 韩语</option><option value="en">English · 英语</option></select><select id="talkScene" class="talk-select"><option>咖啡馆点单</option><option>初次见面</option><option>问路与交通</option><option>求职面试</option><option>自由聊天</option></select><button class="word-chip" id="geminiSettings">⚙ Gemini 设置</button></div><div id="chatMessages" class="chat-messages"></div><form class="chat-form" id="chatForm"><button type="button" class="word-chip" id="talkMic">🎙</button><input id="chatInput" autocomplete="off" placeholder="用韩语回答…"><button class="primary">发送 ↗</button></form><p class="word-info" style="margin:13px 0 0">Gemini API Key 仅保存在此浏览器，并由浏览器直接发送给 Google。请勿在公共设备保存密钥。</p></div>`;
  const make = document.createElement('section'); make.className='subpage'; make.id='make';
  make.innerHTML=`<div class="eyebrow">YOUR WORDS · YOUR STORY</div><h1 class="page-title">用新词写一篇文章</h1><p class="page-desc">添加正在学的词，选一个故事类型，让 Gemini 把它们编进短文。系统会朗读并高亮目标词。</p><div class="card ls-card"><div class="story-tools"><input id="storyWords" class="story-input wide" placeholder="输入词汇，以逗号分隔，例如：천천히, 약속, 따뜻하다"><select id="storyLang" class="story-select"><option value="ko">韩语</option><option value="en">英语</option></select><select id="storyType" class="story-select"><option>日常生活</option><option>校园故事</option><option>旅行冒险</option><option>职场对话</option><option>温暖治愈</option><option>悬疑小故事</option></select><select id="storyLevel" class="story-select"><option>A1 · 入门</option><option>A2 · 初级</option><option>B1 · 中级</option><option>B2 · 进阶</option></select><button class="primary" id="generateStory">生成文章 ✦</button></div><div id="storyStatus" class="word-info">文章会使用你添加的全部词汇，并提供逐词高亮。</div><article id="storyResult" class="story-result"></article><div id="storyActions" style="display:none;margin-top:14px"><button class="word-chip" id="readStory">▶ 朗读全文</button> <button class="word-chip" id="stopStory">■ 停止</button></div></div>`;
  $('.page').append(talk,make);

  const transcript = document.createElement('div'); transcript.id='longTranscript'; transcript.className='transcript';
  const dialogue = $('#listen .dialogue'); dialogue.append(transcript);
  const rowIndex = new Map();
  function renderTranscript(){
    const data=lessons[lang()]; transcript.innerHTML=data.map((r,i)=>`<button class="transcript-row" data-i="${i}"><b>${r[0]}　${r[1]}</b><small>${r[2]}</small><i>▶</i></button>`).join('');
    transcript.querySelectorAll('.transcript-row').forEach(btn=>btn.addEventListener('click',()=>playLine(+btn.dataset.i)));
    $('#lineKo').textContent=data[0][1]; $('#lineEn').textContent=data[0][2];
    $('#listenTitle').textContent=lang()==='ko'?'韩语日记 · 第 3 天 · 咖啡馆点单':'English story · Day 3 · At the café';
  }
  function speakAsync(text,voiceLang,rate=0.9){return new Promise(resolve=>{if(!('speechSynthesis'in window)){resolve();return}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=voiceLang;u.rate=rate;u.onend=resolve;u.onerror=resolve;speechSynthesis.speak(u)})}
  async function playLine(i){const b=transcript.querySelector(`[data-i="${i}"]`);transcript.querySelectorAll('.transcript-row').forEach(x=>x.classList.remove('active'));b?.classList.add('active');const d=lessons[lang()][i];await speakAsync(d[1],lang()==='ko'?'ko-KR':'en-US',.83)}
  window.playWholeLesson=async()=>{for(let i=0;i<lessons[lang()].length;i++){const b=transcript.querySelector(`[data-i="${i}"]`);transcript.querySelectorAll('.transcript-row').forEach(x=>x.classList.remove('active'));b?.classList.add('active');await speakAsync(lessons[lang()][i][1],lang()==='ko'?'ko-KR':'en-US',.87)}};
  renderTranscript();
  const oldSetLang=window.setLang; window.setLang=function(l){oldSetLang(l);renderTranscript()};
  const oldStartStory=window.startStory; window.startStory=function(i){if(i<3){oldStartStory(i);renderTranscript()}else oldStartStory(i)};

  let history=[];
  function apiKey(){return localStorage.getItem('xiaoyuanGeminiKey')||''}
  function setKey(){const k=prompt('粘贴你的 Gemini API Key（只保存在当前浏览器）：');if(k?.trim()){localStorage.setItem('xiaoyuanGeminiKey',k.trim());window.toast('Gemini 设置已保存到此浏览器')}}
  $('#geminiSettings').onclick=setKey;
  function addBubble(text,who,translation=''){const d=document.createElement('div');d.className='bubble '+who;d.textContent=text;if(translation){const s=document.createElement('small');s.textContent=translation;d.append(s)}$('#chatMessages').append(d);$('#chatMessages').scrollTop=$('#chatMessages').scrollHeight;return d}
  $('#chatForm').addEventListener('submit',async e=>{e.preventDefault();const input=$('#chatInput'),text=input.value.trim();if(!text)return;input.value='';const isKo=$('#talkLang').value==='ko';addBubble(text,'user');if(!apiKey()){window.toast('请先在 Gemini 设置中添加 API Key');return}const waiting=addBubble('생각하고 있어요…','bot');const promptText=`You are a kind, patient ${isKo?'Korean':'English'} speaking partner for a Chinese learner. Scenario: ${$('#talkScene').value}. Continue naturally in the target language. Keep your reply to 1-3 short sentences, then add a Chinese translation on a new line prefixed with “中文：”. Gently correct one important learner error if needed, without interrupting conversation. Target language: ${isKo?'Korean':'English'}.`;
    history.push({role:'user',parts:[{text:`${promptText}\nLearner: ${text}`}]});
    try{const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey()},body:JSON.stringify({contents:history,generationConfig:{temperature:.75,maxOutputTokens:240}})});const data=await res.json();if(!res.ok)throw Error(data.error?.message||'Gemini 请求失败');const answer=data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();if(!answer)throw Error('没有收到回复');history.push({role:'model',parts:[{text:answer}]});waiting.remove();const parts=answer.split(/\n中文：/);addBubble(parts[0], 'bot',parts[1]||'');speakAsync(parts[0],isKo?'ko-KR':'en-US',.92)}catch(err){waiting.remove();history.pop();addBubble('请求失败：'+err.message,'bot')}});
  $('#talkLang').onchange=()=>{$('#chatInput').placeholder=$('#talkLang').value==='ko'?'用韩语回答…':'Reply in English…';history=[];$('#chatMessages').innerHTML='';addBubble($('#talkLang').value==='ko'?'안녕하세요! 오늘은 어떤 이야기를 나눠 볼까요?':'Hi! What would you like to talk about today?','bot')};
  $('#talkMic').onclick=()=>{const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Rec){window.toast('此浏览器不支持语音识别，请使用 Chrome 或 Edge');return}const r=new Rec();r.lang=$('#talkLang').value==='ko'?'ko-KR':'en-US';r.onresult=e=>{$('#chatInput').value=e.results[0][0].transcript;$('#chatInput').focus()};r.start()};

  const escapeHtml=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function highlight(text,words){let safe=escapeHtml(text);words.slice().sort((a,b)=>b.length-a.length).forEach(w=>{const escaped=escapeHtml(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');safe=safe.replace(new RegExp(escaped,'gi'),m=>`<mark>${m}</mark>`)});return safe}
  $('#generateStory').onclick=async()=>{const words=$('#storyWords').value.split(/[,，、\s]+/).map(w=>w.trim()).filter(Boolean);if(!words.length){window.toast('先添加几个想学习的词汇');return}if(!apiKey()){setKey();if(!apiKey())return}const isKo=$('#storyLang').value==='ko';$('#storyStatus').textContent='正在创作你的短文…';$('#storyResult').textContent='';$('#storyActions').style.display='none';const prompt=`Write an original language-learning passage in ${isKo?'Korean':'English'} for Chinese-speaking learners. Story type: ${$('#storyType').value}. CEFR level: ${$('#storyLevel').value}. Length: ${isKo?'8–12 natural sentences':'120–180 words'}. Naturally include every vocabulary item exactly as provided where possible: ${words.join(', ')}. Use a short title on the first line. Do not add Chinese translation, markdown, or vocabulary lists.`;
    try{const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey()},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:.75,maxOutputTokens:700}})});const data=await res.json();if(!res.ok)throw Error(data.error?.message||'Gemini 请求失败');const text=data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();if(!text)throw Error('没有收到文章');$('#storyResult').innerHTML=highlight(text,words);$('#storyActions').style.display='block';$('#storyStatus').textContent=`已生成 · ${words.length} 个目标词已高亮`;
    }catch(err){$('#storyStatus').textContent='生成失败：'+err.message}}
  $('#readStory').onclick=()=>{const text=$('#storyResult').innerText;window.speechSynthesis?.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=$('#storyLang').value==='ko'?'ko-KR':'en-US';u.rate=.9;window.speechSynthesis?.speak(u)};$('#stopStory').onclick=()=>window.speechSynthesis?.cancel();
})();
