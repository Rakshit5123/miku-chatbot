window.addEventListener('DOMContentLoaded', () => {
  // --- DOM Elements ---
  const mediaPicker = document.getElementById('media-picker');
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const testHelloBtn = document.getElementById('test-hello-btn');
  const testAssistantBtn = document.getElementById('test-assistant-btn');
  const chatInput = document.getElementById('chat-input');
  const sendBtn = document.getElementById('send-btn');
  const micBtn = document.getElementById('mic-btn');
  const chatLog = document.getElementById('chat-log');
  const chatOutput = document.getElementById('chatOutput');
  const playlist = document.getElementById('playlist');
  const player = document.getElementById('player');
  let currentTrack = 0;

  // --- Media Picker & Playlist ---
  if (mediaPicker) {
    mediaPicker.addEventListener('change', (e) => {
      const files = e.target.files;
      if (files && files.length) loadPickedFiles(files);
    });
  }

  function loadPickedFiles(files) {
    playlist.innerHTML = '';
    for (let i = 0; i < files.length; i++) {
      const li = document.createElement('li');
      li.textContent = files[i].name;
      li.dataset.index = i;
      li.addEventListener('click', () => playIndex(i));
      playlist.appendChild(li);
    }
    currentTrack = 0;
    if (files.length > 0) playIndex(0);
  }

  function playIndex(idx) {
    const li = playlist.children[idx];
    if (!li) return;
    const file = mediaPicker.files[idx];
    if (!file) return;
    player.src = URL.createObjectURL(file);
    player.play();
    currentTrack = idx;
    highlightCurrentTrack();
  }

  function prevSong() {
    if (playlist.children.length === 0) return;
    const prevIdx = (currentTrack - 1 + playlist.children.length) % playlist.children.length;
    playIndex(prevIdx);
  }

  function nextSong() {
    if (playlist.children.length === 0) return;
    const nextIdx = (currentTrack + 1) % playlist.children.length;
    playIndex(nextIdx);
  }

  function highlightCurrentTrack() {
    Array.from(playlist.children).forEach((li, i) => {
      li.style.fontWeight = i === currentTrack ? 'bold' : 'normal';
    });
  }

  if (prevBtn) prevBtn.addEventListener('click', prevSong);
  if (nextBtn) nextBtn.addEventListener('click', nextSong);

  // --- Test Buttons ---
  if (testHelloBtn) testHelloBtn.addEventListener('click', () => handleLocalCommand('hello'));
  if (testAssistantBtn) testAssistantBtn.addEventListener('click', async () => {
    logMessage('You: test assistant');
    setSubtitle('Testing assistant...', 1200);
    await getAssistantReply('Say hello from the backend.');
  });

  // --- Chat Helpers ---
  function logMessage(msg) {
    const div = document.createElement('div');
    div.textContent = msg;
    chatLog.appendChild(div);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function setSubtitle(msg, duration = 2000) {
    if (!chatOutput) return;
    chatOutput.textContent = msg;
    if (duration > 0) {
      setTimeout(() => chatOutput.textContent = '', duration);
    }
  }

  // --- Local Command Handling ---
  function handleLocalCommand(text) {
    const t = text.trim();
    const lower = t.toLowerCase();

    // Greetings
    if (/(^|\b)(hello|hi|hey|yo|sup|good morning|good evening)(\b|!|\.)/i.test(t)) {
      setSubtitle('Hi! I am here!');
      logMessage('Miku: Hi! I am here!');
      if (window.live2dModel) playRandomTapMotion(window.live2dModel);
      return true;
    }

    // Music commands
    if (lower.startsWith('play music') || lower.startsWith('resume music')) { player.play(); setSubtitle('▶️ Playing'); return true; }
    if (lower.startsWith('pause music')) { player.pause(); setSubtitle('⏸️ Paused'); return true; }
    if (lower.startsWith('stop music')) { player.pause(); player.currentTime = 0; setSubtitle('⏹️ Stopped'); return true; }

    // Playlist navigation
    if (lower === 'next song' || lower === 'next') { nextSong(); return true; }
    if (lower === 'previous song' || lower === 'prev' || lower === 'previous') { prevSong(); return true; }

    // Play from URL
    const urlMatch = t.match(/^play\s+(https?:\/\/\S+)/i);
    if (urlMatch) { player.src = urlMatch[1]; player.play(); setSubtitle('▶️ Playing URL'); return true; }

    return false;
  }

  // --- Chat / Assistant ---
  async function getAssistantReply(text) {
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      const reply = data.answer || "Sorry, I didn't get that!";
      logMessage("Miku: " + reply);
      setSubtitle(reply, 2500);
      await playMikuVoice(reply);
      if (window.live2dModel) playRandomTapMotion(window.live2dModel);
    } catch (e) {
      setSubtitle('Assistant unavailable');
      logMessage('Miku: (assistant unavailable)');
    }
  }

  async function playMikuVoice(text) {
    try {
      const res = await fetch('/api/miku-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (data.audioUrl) {
        const audio = new Audio(data.audioUrl);
        audio.play().catch(() => setSubtitle('Audio playback blocked'));
        if (window.live2dModel) fakeLipSync(window.live2dModel, text.length * 30);
      } else if (data.error) {
        setSubtitle('TTS error');
      }
    } catch (e) {
      setSubtitle('TTS service unavailable');
    }
  }

  // --- Send Button & Enter Key ---
  if (sendBtn) sendBtn.addEventListener('click', async () => {
    const message = chatInput.value.trim();
    if (!message) return;
    logMessage('You: ' + message);
    setSubtitle(message, 2000);
    chatInput.value = '';
    const handled = handleLocalCommand(message);
    if (!handled) await getAssistantReply(message);
  });

  if (chatInput) chatInput.addEventListener('keypress', e => {
    if (e.key === 'Enter') sendBtn.click();
  });

  // --- Microphone Button & Speech Recognition ---
  if (micBtn) {
    micBtn.addEventListener('click', () => {
      startRecognition(async (text) => {
        logMessage("You: " + text);
        setSubtitle(text, 2000);
        const handled = handleLocalCommand(text);
        if (!handled) await getAssistantReply(text);
      });
    });
  }

  function startRecognition(onResult) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      logMessage('SpeechRecognition not supported in this browser.');
      return null;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results).map(r => r[0].transcript).join(' ');
      onResult(text);
    };
    rec.onerror = (e) => {};
    rec.onend = () => {};
    rec.start();
    return rec;
  }

  // --- Live2D Initialization (with model path fix!) ---
  const canvas = document.getElementById('live2d-canvas');
  if (canvas) {
    const app = new PIXI.Application({
      view: canvas,
      autoStart: true,
      backgroundAlpha: 0
    });

    // Use the correct model3 path (not model.json)
    const modelPath = 'models/miku.2048/miku.model3.json';
    PIXI.Live2DModel.from(modelPath).then(model => {
      model.scale.set(0.5);
      model.x = app.screen.width / 2;
      model.y = app.screen.height / 2 + 100;
      app.stage.addChild(model);
      window.live2dModel = model; // make accessible globally
    }).catch(err => console.error("Live2D load error:", err));
  }

  // --- Live2D model animation helpers ---
  function playRandomTapMotion(model) {
    // Example: shake effect on click
    if (!model) return;
    const startY = model.y;
    let t = 0, duration = 20;
    function animate() {
      if (t < duration) {
        model.y = startY + Math.sin((t / duration) * Math.PI * 4) * 8;
        t++;
        requestAnimationFrame(animate);
      } else {
        model.y = startY;
      }
    }
    animate();
  }

  function fakeLipSync(model, duration = 1200) {
    // If your Live2D model supports it
    if (model?.internalModel?.coreModel) {
      model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY', 1);
      setTimeout(() => {
        model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY', 0);
      }, duration);
    }
  }
});
