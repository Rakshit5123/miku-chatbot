// === PIXI App Setup ===
const app = new PIXI.Application({
    view: document.getElementById('live2d-canvas'),
    autoStart: true,
    backgroundAlpha: 0,
});
app.renderer.resize(app.view.width, app.view.height);

let MODEL_SPEC = null;

// Helpers
function setSubtitle(text, duration = 2500) {
    const sub = document.getElementById('subtitle-overlay') || document.getElementById('chatOutput');
    if (!sub) return;
    sub.textContent = text;
    clearTimeout(sub._timer);
    sub._timer = setTimeout(() => { sub.textContent = ""; }, duration);
}

function logMessage(text) {
    const p = document.createElement('p');
    p.textContent = text;
    const el = document.getElementById('chat-log');
    if (el) {
        el.appendChild(p);
        el.scrollTop = el.scrollHeight;
    } else {
        console.log('[chat-log missing]', text);
    }
}

function addCuteBounce(model) {
    const baseY = model.position.y;
    let t = 0;
    app.ticker.add(() => {
        t += 0.03;
        model.position.y = baseY + Math.sin(t) * 3;
    });
}

function playIdle(model) {
    const mm = model.internalModel?.motionManager;
    if (!mm) return;
    try { mm.startMotion('Idle', 0, 1); } catch(e) {}
}

function getAvailableMotionGroups() {
    if (!MODEL_SPEC?.FileReferences?.Motions) return [];
    return Object.keys(MODEL_SPEC.FileReferences.Motions);
}

function getExpressionNames() {
    if (!MODEL_SPEC?.FileReferences?.Expressions) return [];
    return MODEL_SPEC.FileReferences.Expressions.map((exp) => {
        const file = typeof exp === 'string' ? exp : exp.File;
        const parts = file.split('/');
        const base = parts[parts.length - 1];
        return base.replace(/\.[^/.]+$/, '');
    }).filter(Boolean);
}

function playMotion(model, group, index = 0, priority = 3) {
    const mm = model.internalModel?.motionManager;
    if (!mm) return;
    try { mm.startMotion(group, index, priority); } catch(e) {}
}

function playRandomTapMotion(model) {
    const groups = getAvailableMotionGroups().filter(g => g !== 'Idle');
    if (!groups.length) return;
    const group = groups[Math.floor(Math.random() * groups.length)];
    let index = 0;
    try {
        const defs = MODEL_SPEC.FileReferences.Motions[group];
        if (Array.isArray(defs) && defs.length) {
            index = Math.floor(Math.random() * defs.length);
        }
    } catch (_) {}
    playMotion(model, group, index, 3);
}

function fakeLipSync(model, duration = 1200) {
    if (!model?.internalModel?.coreModel) return;
    try {
        model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY', 1);
        clearTimeout(model._mouthTimeout);
        model._mouthTimeout = setTimeout(() => {
            model.internalModel.coreModel.setParameterValueById('ParamMouthOpenY', 0);
        }, duration);
    } catch(e) {
        console.log('Lip sync not available');
    }
}

// Speech recognition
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

// Resize helper
function resizeModel(model) {
    app.renderer.resize(app.view.clientWidth, app.view.clientHeight);
    const scaleFactor = Math.min(
        app.renderer.width / model.width,
        app.renderer.height / model.height
    );
    model.scale.set(scaleFactor * 0.9);
    model.position.set(app.renderer.width / 2, app.renderer.height * 0.95);
}

// === Load model ===
(async function loadModel() {
    try {
        const model = await PIXI.live2d.Live2DModel.from('models/miku.2048/miku.model3.json');
        model.anchor.set(0.5, 0.5);
        resizeModel(model);
        app.stage.addChild(model);
        try {
            const res = await fetch('models/miku.2048/miku.model3.json', { cache: 'no-store' });
            if (res.ok) MODEL_SPEC = await res.json();
        } catch (e) {}
        window.live2dModel = model;
        app.stage.interactive = true;
        model.eventMode = 'static';
        model.cursor = 'pointer';
        model.on('pointertap', () => {
            playRandomTapMotion(model);
            setSubtitle("React!", 1000);
        });
        addCuteBounce(model);
        playIdle(model);
        setInterval(() => playIdle(model), 8000);
        window.addEventListener('resize', () => resizeModel(model));
    } catch (err) {
        console.error("Live2D model load error:", err);
    }
})();

// DOM elements
const input = document.getElementById('chat-input');
const log = document.getElementById('chat-log');
const sendBtn = document.getElementById('send-btn');
const micBtn = document.getElementById('mic-btn');
const mediaPicker = document.getElementById('media-picker');
const player = document.getElementById('player');
const playlistEl = document.getElementById('playlist');

// === Playlist management ===
let playlist = [];
let currentTrack = 0;

function renderPlaylist() {
    if (!playlistEl) return;
    playlistEl.innerHTML = '';
    playlist.forEach((item, i) => {
        const li = document.createElement('li');
        li.textContent = `${i + 1}. ${item.name}`;
        if (i === currentTrack) li.classList.add('active');
        li.addEventListener('click', () => playIndex(i));
        playlistEl.appendChild(li);
    });
}

function loadPickedFiles(fileList) {
    playlist = Array.from(fileList).map(f => ({ name: f.name, url: URL.createObjectURL(f) }));
    currentTrack = 0;
    renderPlaylist();
}

function playIndex(i) {
    if (!player || !playlist.length) return;
    currentTrack = Math.max(0, Math.min(i, playlist.length - 1));
    player.src = playlist[currentTrack].url;
    player.play().catch(() => setSubtitle('Cannot play this file'));
    setSubtitle(`▶️ ${playlist[currentTrack].name}`);
    if (window.live2dModel) fakeLipSync(window.live2dModel, 1500);
    renderPlaylist();
}

function nextSong() {
    if (!playlist.length) return;
    playIndex((currentTrack + 1) % playlist.length);
}

function prevSong() {
    if (!playlist.length) return;
    playIndex((currentTrack - 1 + playlist.length) % playlist.length);
}

if (mediaPicker) {
    mediaPicker.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files && files.length) loadPickedFiles(files);
    });
}

const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
if (prevBtn) prevBtn.addEventListener('click', prevSong);
if (nextBtn) nextBtn.addEventListener('click', nextSong);

// Test buttons
const testHelloBtn = document.getElementById('test-hello-btn');
const testAssistantBtn = document.getElementById('test-assistant-btn');
if (testHelloBtn) testHelloBtn.addEventListener('click', () => {
    handleLocalCommand('hello');
});
if (testAssistantBtn) testAssistantBtn.addEventListener('click', async () => {
    logMessage('You: test assistant');
    setSubtitle('Testing assistant...', 1200);
    await getAssistantReply('Say hello from the backend.');
});

// === Local command handler ===
function handleLocalCommand(text) {
    const t = text.trim();
    const lower = t.toLowerCase();

    // Friendly greetings
    if (/(^|\b)(hello|hi|hey|yo|sup|good morning|good evening)(\b|!|\.)/i.test(lower)) {
        setSubtitle('Hi! I am here!');
        logMessage('Miku: Hi! I am here!');
        if (window.live2dModel) playRandomTapMotion(window.live2dModel);
        return true;
    }

    // YouTube local command
    const ytMatch = lower.match(/(?:open\s+youtube|play.*on\s+youtube|play\s+youtube|youtube)\s+(.+)/i);
    if (ytMatch) {
        const q = ytMatch[1].trim();
        const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
        window.open(url, '_blank');
        setSubtitle(`🔎 YouTube: ${q}`);
        logMessage(`Miku: Opening YouTube search for "${q}"`);
        return true;
    }

    // Timer
    const timerMatch = lower.match(/(?:set\s+a\s+)?timer(?:\s+for)?\s+(\d+)\s*(second|seconds|minute|minutes|hour|hours|sec|min|hr|h|m|s)\b/);
    if (timerMatch) {
        const n = parseInt(timerMatch[1], 10);
        const unit = timerMatch[2];
        const mult = /hour|hr|h/i.test(unit) ? 3600000 : /minute|min|m/i.test(unit) ? 60000 : 1000;
        const ms = Math.max(1000, n * mult);
        setSubtitle(`Timer set for ${n} ${unit}`);
        logMessage(`Timer set for ${n} ${unit}`);
        setTimeout(() => {
            setSubtitle('⏰ Timer done!');
            logMessage('⏰ Timer done!');
            if (window.live2dModel) playRandomTapMotion(window.live2dModel);
        }, ms);
        return true;
    }

    // Music commands
    if (lower.startsWith('play music') || lower.startsWith('resume music')) {
        if (player) {
            if (playlist.length) {
                if (!player.src) playIndex(currentTrack); 
                else player.play();
            } else {
                if (!player.src) player.src = 'media/sample.mp3';
                player.play().catch(() => setSubtitle('Pick files or say "play <url>"'));
            }
            setSubtitle('▶️ Playing');
            if (window.live2dModel) fakeLipSync(window.live2dModel, 1500);
        }
        return true;
    }
    if (lower.startsWith('pause music')) {
        if (player) player.pause();
        setSubtitle('⏸️ Paused');
        return true;
    }
    if (lower.startsWith('stop music')) {
        if (player) { 
            player.pause(); 
            player.currentTime = 0; 
        }
        setSubtitle('⏹️ Stopped');
        return true;
    }

    // Play from URL
    const urlMatch = t.match(/^play\s+(https?:\/\/\S+)/i);
    if (urlMatch && player) {
        player.src = urlMatch[1];
        player.play().catch(() => setSubtitle('Could not play this URL'));
        setSubtitle('▶️ Playing URL');
        if (window.live2dModel) fakeLipSync(window.live2dModel, 1500);
        return true;
    }

    // Playlist navigation
    if (lower === 'next song' || lower === 'next') { 
        nextSong(); 
        return true; 
    }
    if (lower === 'previous song' || lower === 'prev' || lower === 'previous') { 
        prevSong(); 
        return true; 
    }
    const trackMatch = lower.match(/^play (?:track|song)\s+(\d+)/i);
    if (trackMatch) { 
        const idx = Math.max(1, parseInt(trackMatch[1], 10)); 
        playIndex(idx - 1); 
        return true; 
    }
    if (lower === 'list songs' || lower === 'playlist') {
        if (playlist.length) {
            logMessage('Playlist:');
            playlist.forEach((p, i) => logMessage(`${i + 1}. ${p.name}`));
        } else {
            logMessage('Playlist is empty. Use the file picker.');
        }
        return true;
    }

    // Weather
    const weatherMatch = t.match(/^weather(?:\s+in)?\s+(.+)/i);
    if (weatherMatch) {
        fetchWeather(weatherMatch[1]);
        return true;
    }

    // Reminder
    const remindMatch = t.match(/^remind me in\s+(\d+)\s*(second|seconds|minute|minutes|hour|hours)\s*(?:to\s+|that\s+)?(.+)?/i);
    if (remindMatch) {
        const n = parseInt(remindMatch[1], 10);
        const unit = remindMatch[2];
        const msg = remindMatch[3] || 'your task';
        const mult = /hour/i.test(unit) ? 3600000 : /minute/i.test(unit) ? 60000 : 1000;
        const ms = Math.max(1000, n * mult);
        setSubtitle(`Reminder set in ${n} ${unit}`);
        logMessage(`Reminder set: ${msg}`);
        setTimeout(() => { 
            setSubtitle(`⏰ Reminder: ${msg}`); 
            logMessage(`⏰ Reminder: ${msg}`); 
        }, ms);
        return true;
    }

    return false;
}

async function fetchWeather(city) {
    try {
        setSubtitle(`Looking up weather for ${city}...`);
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
        const geo = await geoRes.json();
        if (!geo.results || !geo.results.length) {
            setSubtitle('City not found');
            logMessage('City not found');
            return;
        }
        const { latitude, longitude, name, country } = geo.results[0];
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
        const w = await wRes.json();
        const cw = w.current_weather;
        const msg = `Weather in ${name}, ${country}: ${cw.temperature}°C, wind ${cw.windspeed} km/h`;
        logMessage(`Miku: ${msg}`);
        setSubtitle(msg, 4000);
    } catch (e) {
        setSubtitle('Weather service error');
    }
}

// === Chat integration ===
if (sendBtn) sendBtn.addEventListener('click', async () => {
    const message = input.value.trim();
    if (message) {
        logMessage("You: " + message);
        setSubtitle(message, 2000);
        const handled = handleLocalCommand(message);
        if (!handled) await getAssistantReply(message);
        input.value = '';
    }
});

if (input) input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && sendBtn) sendBtn.click();
});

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

// Helper: POST JSON with fallback
async function postJSONWithFallback(path, payload) {
    const opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    };
    try {
        const res = await fetch(path, opts);
        if (res.ok) return res.json();
    } catch (_) {}
    try {
        const base = 'http://localhost:3000';
        const res2 = await fetch(base + path, opts);
        if (res2.ok) return res2.json();
        throw new Error('Request failed: ' + res2.status);
    } catch (err) {
        console.warn('postJSONWithFallback error for', path, err);
        throw err;
    }
}

// Updated TTS function with browser speech synthesis
async function playMikuVoice(text) {
    try {
        const { audioUrl, useBrowserTTS, error } = await postJSONWithFallback('/api/miku-tts', { text });
        
        if (useBrowserTTS) {
            // Use browser's built-in speech synthesis
            const synth = window.speechSynthesis;
            const utterance = new SpeechSynthesisUtterance(text);
            
            // Try to find a suitable voice (prefer Japanese or female)
            const voices = synth.getVoices();
            const preferredVoice = voices.find(voice => 
                voice.lang.includes('ja') || 
                voice.name.toLowerCase().includes('female') ||
                voice.name.toLowerCase().includes('google')
            ) || voices[0];
            
            if (preferredVoice) {
                utterance.voice = preferredVoice;
            }
            
            utterance.rate = 0.9;
            utterance.pitch = 1.2;
            
            synth.speak(utterance);
            if (window.live2dModel) fakeLipSync(window.live2dModel, text.length * 50);
            return;
        }
        
        if (error) {
            setSubtitle('TTS error');
            return;
        }
        
        if (audioUrl) {
            const audio = new Audio(audioUrl);
            audio.play().catch(() => setSubtitle('Audio playback blocked'));
            if (window.live2dModel) fakeLipSync(window.live2dModel, text.length * 30);
        }
    } catch (e) {
        setSubtitle('TTS service unavailable');
    }
}

async function getAssistantReply(text) {
    try {
        const { answer, error } = await postJSONWithFallback('/api/assistant', { text });
        if (error) {
            setSubtitle('Assistant error');
            logMessage('Miku: (assistant error)');
            return;
        }
        const reply = answer || "Sorry, I didn't get that!";
        logMessage("Miku: " + reply);
        setSubtitle(reply, 2500);

        // Play Miku's voice
        await playMikuVoice(reply);

        if (window.live2dModel) {
            playRandomTapMotion(window.live2dModel);
        }
    } catch (e) {
        setSubtitle('Assistant unavailable');
        logMessage('Miku: (assistant unavailable)');
    }
}
