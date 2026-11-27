const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const readVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const accentColor = readVar('--accent');
const accentRgb = readVar('--accent-rgb');
const starRgb = readVar('--star-rgb');
const creamRgb = readVar('--cream-rgb');
const textColor = readVar('--text');
const mutedColor = readVar('--muted');
const coverColor = readVar('--cover');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const timing = {
    normal: { build: 1500, release: 2400 },
    intro: { build: 3200, release: 3000 }
};

const tiers = [
    { dpr: Math.min(window.devicePixelRatio || 1, 2), stars: 140, particles: 260, shooting: true },
    { dpr: 1, stars: 64, particles: 110, shooting: false }
];

const lowSpec = Boolean(
    (navigator.deviceMemory && navigator.deviceMemory <= 3) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
);

const memories = $$('#memory-data .memory-item').map((item) => ({
    photo: $('img', item).getAttribute('src'),
    alt: $('img', item).getAttribute('alt') || '',
    date: $('.memory-date', item).textContent.trim(),
    title: $('h3', item).textContent.trim(),
    story: $('p', item).textContent.trim()
}));

const wishes = $$('#wish-data li').map((item) => item.textContent.trim());

const pages = $$('.page');
const navDots = $$('.nav-dot');
const chapterLabel = $('#chapter-label');

const bgCanvas = $('#universe-canvas');
const bgCtx = bgCanvas.getContext('2d');
const constCanvas = $('#constellation-canvas');
const constCtx = constCanvas.getContext('2d');
const scratchCanvas = $('#scratch-canvas');
const scratchCtx = scratchCanvas.getContext('2d');

const streakTints = [creamRgb, starRgb];
const particleTints = [creamRgb, starRgb, accentRgb];

let tierIndex = lowSpec ? 1 : 0;
let quality = tiers[tierIndex];
let dpr = quality.dpr;
let currentPage = 1;
let warpMultiplier = 1;
let warpBuild = timing.normal.build;
let warpRelease = timing.normal.release;
let currentMemoryIndex = 0;
let width = window.innerWidth;
let height = window.innerHeight;
let bgStars = [];
let shootingStars = [];
let warpParticles = [];
let constellationNodes = [];
let warpStart = 0;
let navToken = 0;
let navigating = false;
let constDrawn = false;
const connectedStars = new Set();

document.documentElement.classList.toggle('lite', tierIndex > 0);

function applyTier(index) {
    tierIndex = index;
    quality = tiers[index];
    dpr = quality.dpr;
    document.documentElement.classList.toggle('lite', index > 0);
    if (warpParticles.length > quality.particles) warpParticles.length = quality.particles;
}

function fitCanvas(canvas, ctx, w, h) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function computeConstellationNodes() {
    const cx = width / 2;
    const cy = height / 2 + 8;
    const rx = Math.min(width * 0.34, 175);
    const ry = Math.min(height * 0.22, 130);
    const heart = [
        { dx: -0.95, dy: -0.35 },
        { dx: -0.55, dy: 0.45 },
        { dx: 0, dy: 0.95 },
        { dx: 0.55, dy: 0.45 },
        { dx: 0.95, dy: -0.35 }
    ];

    constellationNodes = heart.map((point, index) => ({
        id: index,
        x: cx + point.dx * rx,
        y: cy + point.dy * ry,
        phase: index * 1.3
    }));
}

function resizeAllCanvases() {
    width = window.innerWidth || document.documentElement.clientWidth || 360;
    height = window.innerHeight || document.documentElement.clientHeight || 640;
    fitCanvas(bgCanvas, bgCtx, width, height);
    fitCanvas(constCanvas, constCtx, width, height);
    computeConstellationNodes();
}

function initBackgroundStars() {
    const count = Math.min(quality.stars, Math.max(40, Math.floor((width * height) / 8000)));
    bgStars = [];
    for (let i = 0; i < count; i++) {
        bgStars.push({
            x: Math.random() * width,
            y: Math.random() * height,
            px: 0,
            py: 0,
            streak: false,
            z: Math.random() * 2 + 0.5,
            r: Math.random() * 1.3 + 0.4,
            alpha: Math.random() * 0.6 + 0.2,
            twinkle: Math.random() * 0.015 + 0.004,
            tint: Math.random() < 0.3 ? creamRgb : starRgb
        });
    }
}

function spawnShootingStar() {
    shootingStars.push({
        x: Math.random() * width * 0.8,
        y: Math.random() * height * 0.35,
        vx: 7 + Math.random() * 5,
        vy: 3.5 + Math.random() * 3,
        life: 1
    });
}

function seedParticle(particle) {
    const roll = Math.random();
    const angle = Math.random() * Math.PI * 2;
    particle.angle = angle;
    particle.cos = Math.cos(angle);
    particle.sin = Math.sin(angle);
    particle.dist = Math.random() * 60;
    particle.tail = 0;
    particle.speed = 1.5 + Math.random() * 4.5;
    particle.tint = roll < 0.45 ? creamRgb : roll < 0.8 ? starRgb : accentRgb;
    return particle;
}

function currentBoost(now) {
    if (!warpStart) return 0;
    const t = now - warpStart;
    if (t < warpBuild) return Math.pow(t / warpBuild, 2.2);
    const u = (t - warpBuild) / warpRelease;
    if (u >= 1) return 0;
    return Math.pow(1 - u, 2);
}

function currentFlash(now) {
    if (!warpStart) return 0;
    const t = now - warpStart;
    const rise = warpBuild * 0.8;
    if (t < rise) return 0;
    if (t < warpBuild) return Math.pow((t - rise) / (warpBuild - rise), 2);
    return Math.max(0, 1 - (t - warpBuild) / 800);
}

function drawWarpEffects(boost, flash, ox, oy) {
    const reach = Math.hypot(width, height);

    if (boost > 0.02) {
        while (warpParticles.length < quality.particles) warpParticles.push(seedParticle({}));

        const glow = bgCtx.createRadialGradient(ox, oy, 0, ox, oy, reach * (0.1 + boost * 0.45));
        glow.addColorStop(0, `rgba(${creamRgb}, ${0.6 * boost})`);
        glow.addColorStop(1, `rgba(${creamRgb}, 0)`);
        bgCtx.fillStyle = glow;
        bgCtx.fillRect(0, 0, width, height);

        const gain = 1 + boost * 26;
        const tailGain = 1.5 + boost * 3;

        for (const particle of warpParticles) {
            const speed = particle.speed * gain;
            particle.dist += speed;
            if (particle.dist > reach) seedParticle(particle);
            particle.tail = Math.min(particle.dist, speed * tailGain);
        }

        bgCtx.lineWidth = 1.2 * (0.7 + boost * 1.3);
        const alpha = Math.min(1, boost * 1.6) * 0.75;

        for (const tint of particleTints) {
            bgCtx.beginPath();
            for (const particle of warpParticles) {
                if (particle.tint !== tint) continue;
                const from = particle.dist - particle.tail;
                bgCtx.moveTo(ox + particle.cos * from, oy + particle.sin * from);
                bgCtx.lineTo(ox + particle.cos * particle.dist, oy + particle.sin * particle.dist);
            }
            bgCtx.strokeStyle = `rgba(${tint}, ${alpha})`;
            bgCtx.stroke();
        }
    } else if (warpParticles.length) {
        warpParticles = [];
    }

    if (flash > 0) {
        const burst = bgCtx.createRadialGradient(ox, oy, 0, ox, oy, reach * 0.8);
        burst.addColorStop(0, `rgba(${creamRgb}, ${flash * 0.8})`);
        burst.addColorStop(1, `rgba(${creamRgb}, ${flash * 0.3})`);
        bgCtx.fillStyle = burst;
        bgCtx.fillRect(0, 0, width, height);
    }
}

function drawStreaks() {
    bgCtx.lineWidth = 1.4;
    for (const tint of streakTints) {
        bgCtx.beginPath();
        for (const star of bgStars) {
            if (!star.streak || star.tint !== tint) continue;
            bgCtx.moveTo(star.px, star.py);
            bgCtx.lineTo(star.x, star.y);
        }
        bgCtx.strokeStyle = `rgba(${tint}, 0.85)`;
        bgCtx.stroke();
    }
}

function drawBackground(boost, flash, effective) {
    const ox = width / 2;
    const oy = height / 2;
    const warping = effective > 1.2;

    if (boost > 0.02) {
        bgCtx.globalCompositeOperation = 'destination-out';
        bgCtx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        bgCtx.fillRect(0, 0, width, height);
        bgCtx.globalCompositeOperation = 'source-over';
    } else {
        bgCtx.clearRect(0, 0, width, height);
    }

    for (const star of bgStars) {
        star.alpha += star.twinkle;
        if (star.alpha > 0.9 || star.alpha < 0.15) star.twinkle *= -1;

        if (warping) {
            const angle = Math.atan2(star.y - oy, star.x - ox);
            const speed = effective * star.z * 0.9;
            star.px = star.x;
            star.py = star.y;
            star.x += Math.cos(angle) * speed;
            star.y += Math.sin(angle) * speed;

            if (star.x < 0 || star.x > width || star.y < 0 || star.y > height) {
                star.x = ox + (Math.random() - 0.5) * 100;
                star.y = oy + (Math.random() - 0.5) * 100;
                star.streak = false;
            } else {
                star.streak = true;
            }
        } else {
            star.streak = false;
            star.y -= 0.06 * star.z;
            if (star.y < 0) star.y = height;
            bgCtx.beginPath();
            bgCtx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
            bgCtx.fillStyle = `rgba(${star.tint}, ${star.alpha})`;
            bgCtx.fill();
        }
    }

    if (warping) drawStreaks();

    if (quality.shooting && !warping && Math.random() < 0.003) spawnShootingStar();

    for (let i = shootingStars.length - 1; i >= 0; i--) {
        const shot = shootingStars[i];
        shot.x += shot.vx;
        shot.y += shot.vy;
        shot.life -= 0.016;

        if (shot.life <= 0) {
            shootingStars.splice(i, 1);
            continue;
        }

        const tailX = shot.x - shot.vx * 11;
        const tailY = shot.y - shot.vy * 11;
        const trail = bgCtx.createLinearGradient(shot.x, shot.y, tailX, tailY);
        trail.addColorStop(0, `rgba(${starRgb}, ${shot.life})`);
        trail.addColorStop(1, `rgba(${starRgb}, 0)`);
        bgCtx.beginPath();
        bgCtx.moveTo(shot.x, shot.y);
        bgCtx.lineTo(tailX, tailY);
        bgCtx.strokeStyle = trail;
        bgCtx.lineWidth = 2;
        bgCtx.stroke();
    }

    drawWarpEffects(boost, flash, ox, oy);
}

function drawConstellation() {
    const time = Date.now() * 0.003;

    constCtx.beginPath();
    constellationNodes.forEach((node, index) => {
        if (index === 0) constCtx.moveTo(node.x, node.y);
        else constCtx.lineTo(node.x, node.y);
    });
    constCtx.strokeStyle = `rgba(${starRgb}, 0.14)`;
    constCtx.lineWidth = 1;
    constCtx.setLineDash([4, 6]);
    constCtx.stroke();
    constCtx.setLineDash([]);

    const activeIds = Array.from(connectedStars).sort((a, b) => a - b);
    if (activeIds.length > 1) {
        constCtx.beginPath();
        activeIds.forEach((id, index) => {
            const node = constellationNodes[id];
            if (index === 0) constCtx.moveTo(node.x, node.y);
            else constCtx.lineTo(node.x, node.y);
        });
        if (activeIds.length === constellationNodes.length) {
            constCtx.lineTo(width / 2, constellationNodes[0].y + 24);
            constCtx.lineTo(constellationNodes[0].x, constellationNodes[0].y);
        }
        constCtx.strokeStyle = `rgba(${accentRgb}, 0.85)`;
        constCtx.lineWidth = 2;
        constCtx.stroke();
    }

    constellationNodes.forEach((node) => {
        const done = connectedStars.has(node.id);
        const radius = (done ? 22 : 17) + Math.sin(time + node.phase) * 2;
        const tint = done ? accentRgb : starRgb;

        const glow = constCtx.createRadialGradient(node.x, node.y, 1, node.x, node.y, radius);
        glow.addColorStop(0, `rgba(${tint}, ${done ? 0.5 : 0.35})`);
        glow.addColorStop(1, `rgba(${tint}, 0)`);
        constCtx.beginPath();
        constCtx.arc(node.x, node.y, radius, 0, Math.PI * 2);
        constCtx.fillStyle = glow;
        constCtx.fill();

        constCtx.beginPath();
        constCtx.arc(node.x, node.y, done ? 5 : 4, 0, Math.PI * 2);
        constCtx.fillStyle = done ? accentColor : textColor;
        constCtx.fill();

        constCtx.font = '500 12px Figtree, system-ui, sans-serif';
        constCtx.fillStyle = done ? accentColor : mutedColor;
        constCtx.textAlign = 'center';
        constCtx.fillText(String(node.id + 1), node.x, node.y + 28);
    });
}

let lastFrame = 0;
let frameAvg = 16;
let sampled = 0;
let slowCount = 0;

function watchFrames(delta) {
    if (delta >= 250) return;
    frameAvg += (delta - frameAvg) * 0.05;
    sampled++;
    if (tierIndex >= tiers.length - 1 || sampled <= 90) return;

    slowCount = frameAvg > 27 ? slowCount + 1 : 0;
    if (slowCount > 45) {
        slowCount = 0;
        sampled = 0;
        applyTier(tierIndex + 1);
        resizeAllCanvases();
        initBackgroundStars();
    }
}

function renderLoop(now) {
    const delta = lastFrame ? now - lastFrame : 16;
    lastFrame = now;
    watchFrames(delta);
    holdStep(Math.min(delta, 50));

    const boost = currentBoost(now);
    const flash = currentFlash(now);
    const effective = Math.max(warpMultiplier, 1 + boost * 34);

    drawBackground(boost, flash, effective);

    if (currentPage === 2 || constDrawn) {
        constCtx.clearRect(0, 0, width, height);
        constDrawn = false;
        if (currentPage === 2) {
            const alpha = Math.max(0, 1 - boost * 1.6);
            if (alpha > 0) {
                constCtx.globalAlpha = alpha;
                drawConstellation();
                constCtx.globalAlpha = 1;
                constDrawn = true;
            }
        }
    }

    requestAnimationFrame(renderLoop);
}

const sfx = {
    button: $('#sfx-tombol'),
    star: $('#sfx-bintang'),
    warp: $('#sfx-warp')
};

const softScale = [392, 440, 523.25, 587.33, 659.25, 783.99];
const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
const starNotes = [659.25, 783.99, 880, 1046.5, 1318.51];

let audioCtx = null;
let masterGain = null;
let noiseBuffer = null;
let lastButtonSound = -1;

function ensureAudio() {
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        audioCtx = new AudioContextClass();

        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.9;

        const echo = audioCtx.createDelay(1);
        echo.delayTime.value = 0.23;
        const feedback = audioCtx.createGain();
        feedback.gain.value = 0.38;
        const tone = audioCtx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.value = 3200;
        const wet = audioCtx.createGain();
        wet.gain.value = 0.5;

        masterGain.connect(audioCtx.destination);
        masterGain.connect(echo);
        echo.connect(tone);
        tone.connect(feedback);
        feedback.connect(echo);
        tone.connect(wet);
        wet.connect(audioCtx.destination);
    }

    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

function getNoise() {
    if (!noiseBuffer) {
        noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
}

function bell(freq, start, length, volume) {
    const partials = [[1, 1], [2.01, 0.42], [3.98, 0.16]];
    partials.forEach(([ratio, level]) => {
        const osc = audioCtx.createOscillator();
        const amp = audioCtx.createGain();
        const decay = length / (1 + (ratio - 1) * 0.6);
        osc.type = 'sine';
        osc.frequency.value = freq * ratio;
        osc.detune.value = (Math.random() - 0.5) * 8;
        amp.gain.setValueAtTime(0.0001, start);
        amp.gain.exponentialRampToValueAtTime(volume * level, start + 0.006);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + decay);
        osc.connect(amp);
        amp.connect(masterGain);
        osc.start(start);
        osc.stop(start + decay + 0.05);
    });
}

function glow(freq, start, length, volume, attack) {
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.985, start);
    osc.frequency.exponentialRampToValueAtTime(freq, start + attack);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(volume, start + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(amp);
    amp.connect(masterGain);
    osc.start(start);
    osc.stop(start + length + 0.05);
}

function pop(start, volume) {
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, start);
    osc.frequency.exponentialRampToValueAtTime(110, start + 0.1);
    amp.gain.setValueAtTime(volume, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
    osc.connect(amp);
    amp.connect(masterGain);
    osc.start(start);
    osc.stop(start + 0.14);
}

function synthButton() {
    if (!ensureAudio()) return;
    const t = audioCtx.currentTime;
    if (t - lastButtonSound < 0.07) return;
    lastButtonSound = t;
    const root = softScale[Math.floor(Math.random() * softScale.length)];
    glow(root, t, 1.8, 0.07, 0.04);
    glow(root * 1.5, t + 0.06, 1.5, 0.035, 0.05);
    glow(root * 3, t + 0.12, 1.1, 0.012, 0.06);
}

function synthStar(index) {
    if (!ensureAudio()) return;
    const t = audioCtx.currentTime;
    const note = starNotes[index % starNotes.length];
    pop(t, 0.1);
    bell(note, t, 2.2, 0.2);
    bell(note * 2, t + 0.05, 1.8, 0.08);
    bell(note * 1.5, t + 0.11, 1.6, 0.06);
    for (let i = 0; i < 3; i++) {
        bell(2000 + Math.random() * 2200, t + 0.08 + Math.random() * 0.5, 0.35, 0.035);
    }
}

function synthWarp(build) {
    if (!ensureAudio()) return;
    const t = audioCtx.currentTime;

    const noise = audioCtx.createBufferSource();
    const band = audioCtx.createBiquadFilter();
    const noiseAmp = audioCtx.createGain();
    noise.buffer = getNoise();
    noise.loop = true;
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(180, t);
    band.frequency.exponentialRampToValueAtTime(3800, t + build);
    noiseAmp.gain.setValueAtTime(0.0001, t);
    noiseAmp.gain.exponentialRampToValueAtTime(0.12, t + build);
    noiseAmp.gain.exponentialRampToValueAtTime(0.0001, t + build + 1.8);
    noise.connect(band);
    band.connect(noiseAmp);
    noiseAmp.connect(masterGain);
    noise.start(t);
    noise.stop(t + build + 2);

    [[196, 'sine', 0.07], [295, 'triangle', 0.03]].forEach(([freq, type, level]) => {
        const osc = audioCtx.createOscillator();
        const amp = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 4, t + build);
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(level, t + build);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + build + 2.2);
        osc.connect(amp);
        amp.connect(masterGain);
        osc.start(t);
        osc.stop(t + build + 2.3);
    });

    for (let i = 0; i < 7; i++) {
        bell(scale[i + 2], t + build + i * 0.11, 2.6, 0.11 - i * 0.008);
    }
}

function hasFile(element) {
    return Boolean(
        element &&
        element.getAttribute('src') &&
        !element.error &&
        element.networkState !== HTMLMediaElement.NETWORK_NO_SOURCE
    );
}

function playSfx(name, fallback, rate) {
    const element = sfx[name];
    if (!hasFile(element)) {
        fallback();
        return;
    }

    element.volume = Math.min(1, Number(element.dataset.volume || 1));
    element.preservesPitch = false;
    element.playbackRate = rate || 1;
    element.currentTime = 0;
    element.play().catch((error) => {
        if (error.name !== 'AbortError') fallback();
    });
}

document.addEventListener('pointerdown', (event) => {
    ensureAudio();
    if (navigating) return;
    if (event.target.closest('.btn, .link, .nav-dot, .close, .audio')) playSfx('button', synthButton);
});

const song = $('#lagu');
const audioButton = $('#audio-toggle');
const audioText = $('#audio-text');
const volumeSlider = $('#volume');
const volumeKey = 'cosmic-volume';

let userStopped = false;
let songWanted = false;
let songPrimed = false;

function readSavedVolume() {
    try {
        const value = parseFloat(localStorage.getItem(volumeKey));
        return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
    } catch (error) {
        return null;
    }
}

function applyVolume(value) {
    const level = Math.min(1, Math.max(0, value));
    song.volume = level;
    volumeSlider.value = String(level);
    volumeSlider.style.setProperty('--fill', `${Math.round(level * 100)}%`);
}

function saveVolume() {
    try {
        localStorage.setItem(volumeKey, String(song.volume));
    } catch (error) {
        return;
    }
}

function setAudioState(playing) {
    audioButton.classList.toggle('on', playing);
    audioText.textContent = playing ? audioButton.dataset.on : audioButton.dataset.off;
}

function primeSong() {
    if (songPrimed) return;
    songPrimed = true;
    if (song.readyState === 0 && song.networkState !== 2) {
        song.preload = 'auto';
        song.load();
    }
}

function startSong() {
    if (userStopped) return;
    songWanted = true;
    try {
        song.currentTime = 0;
    } catch (error) {
        songWanted = true;
    }
    const attempt = song.play();
    if (attempt && attempt.catch) attempt.catch(() => {});
}

function retrySong() {
    if (!songWanted || !song.paused) return;
    const attempt = song.play();
    if (attempt && attempt.catch) attempt.catch(() => {});
}

['pointerup', 'touchend', 'mouseup', 'click', 'keydown'].forEach((name) => {
    window.addEventListener(name, retrySong, { passive: true });
});

applyVolume(readSavedVolume() !== null ? readSavedVolume() : Math.min(1, Number(song.dataset.volume || 1)));

volumeSlider.addEventListener('input', () => applyVolume(Number(volumeSlider.value)));
volumeSlider.addEventListener('change', saveVolume);

audioButton.addEventListener('click', () => {
    songWanted = false;
    if (song.paused) {
        userStopped = false;
        song.play().then(() => setAudioState(true)).catch(() => setAudioState(false));
    } else {
        userStopped = true;
        song.pause();
        setAudioState(false);
    }
});

song.addEventListener('pause', () => setAudioState(false));
song.addEventListener('play', () => setAudioState(true));
song.addEventListener('playing', () => {
    songWanted = false;
});

const igniteStage = $('#ignite-stage');
const ringFill = $('#ring-fill');
const starA = $('#star-a');
const starB = $('#star-b');
const igniteStatus = $('#ignite-status');
const idleStatus = igniteStatus.textContent.trim();
const ringLength = 471;
const holdRate = 84;
const releaseRate = 150;
const songTrigger = 10;

let songStarted = false;
let holdValue = 0;
let lastHold = -1;
let isHolding = false;
let igniteDone = false;

function holdStep(delta) {
    if (isHolding && currentPage === 1) {
        holdValue = Math.min(100, holdValue + holdRate * delta / 1000);
        warpMultiplier = 1 + (holdValue / 100) * 6;
    } else if (!isHolding && holdValue > 0 && holdValue < 100) {
        holdValue = Math.max(0, holdValue - releaseRate * delta / 1000);
        warpMultiplier = 1 + (holdValue / 100) * 6;
    }

    if (isHolding && !songStarted && holdValue >= songTrigger) {
        songStarted = true;
        startSong();
    }

    if (holdValue !== lastHold) {
        lastHold = holdValue;
        ringFill.style.strokeDashoffset = ringLength - (holdValue / 100) * ringLength;
        const pull = (holdValue / 100) * 76;
        const grow = 1 + holdValue / 160;
        starA.style.transform = holdValue ? `translateX(${pull}px) scale(${grow})` : '';
        starB.style.transform = holdValue ? `translateX(-${pull}px) scale(${grow})` : '';
    }

    if (holdValue >= 100 && currentPage === 1 && !igniteDone) {
        igniteDone = true;
        isHolding = false;
        igniteStage.classList.remove('holding');
        igniteStatus.textContent = igniteStatus.dataset.done;
        if (!songStarted) startSong();
        songStarted = true;
        navigateToPage(2, 'intro');
        setTimeout(() => {
            songStarted = false;
            holdValue = 0;
            igniteDone = false;
            warpMultiplier = 1;
            igniteStatus.textContent = idleStatus;
        }, timing.intro.build + 300);
    }
}

function beginHold(event) {
    event.preventDefault();
    if (currentPage !== 1 || navigating) return;
    isHolding = true;
    primeSong();
    playSfx('button', synthButton);
    igniteStage.classList.add('holding');
    igniteStatus.textContent = igniteStatus.dataset.holding;
}

function stopHold() {
    isHolding = false;
    igniteStage.classList.remove('holding');
    if (holdValue < 100 && currentPage === 1) igniteStatus.textContent = idleStatus;
    if (songStarted && !igniteDone) {
        songStarted = false;
        songWanted = false;
        song.pause();
        try {
            song.currentTime = 0;
        } catch (error) {
            return;
        }
    }
}

igniteStage.addEventListener('mousedown', beginHold);
igniteStage.addEventListener('touchstart', beginHold, { passive: false });
window.addEventListener('mouseup', stopHold);
window.addEventListener('touchend', stopHold);

function navigateToPage(target, mode) {
    if (target === currentPage || navigating) return;
    navigating = true;
    navToken += 1;
    const token = navToken;

    const intro = mode === 'intro';
    const profile = intro ? timing.intro : timing.normal;
    warpBuild = profile.build;
    warpRelease = profile.release;

    const leaving = $(`#page-${currentPage}`);
    const wait = reduceMotion ? 50 : profile.build;

    if (!reduceMotion) warpStart = performance.now();
    if (!(intro && !userStopped)) playSfx('warp', () => synthWarp(profile.build / 1000));

    pages.forEach((page) => page.classList.remove('active'));
    leaving.style.setProperty('--leave', `${profile.build}ms`);
    leaving.classList.add('leaving');

    setTimeout(() => {
        leaving.classList.remove('leaving');
        currentPage = target;
        const page = $(`#page-${target}`);
        page.classList.add('active');
        chapterLabel.textContent = page.dataset.chapter;
        navDots.forEach((dot) => dot.classList.toggle('active', Number(dot.dataset.goto) === target));
        if (target === 3) setTimeout(initScratch, 120);
    }, wait);

    setTimeout(() => {
        navigating = false;
    }, wait + (reduceMotion ? 0 : 1000));

    setTimeout(() => {
        if (token === navToken) warpStart = 0;
    }, wait + (reduceMotion ? 0 : profile.release));
}

const modal = $('#memory-modal');
const photo = $('#memory-photo');
const memoryDate = $('#memory-date');
const memoryTitle = $('#memory-title');
const memoryStory = $('#memory-story');
const hint = $('#constellation-hint');
const starCounter = $('#star-counter');

photo.addEventListener('error', () => photo.classList.add('empty'));
photo.addEventListener('load', () => photo.classList.remove('empty'));

function openMemory(index) {
    if (!memories.length) return;
    currentMemoryIndex = index % memories.length;
    connectedStars.add(index);
    starCounter.textContent = connectedStars.size;
    hint.classList.toggle('done', connectedStars.size === constellationNodes.length);

    const item = memories[currentMemoryIndex];
    photo.classList.remove('empty');
    photo.src = item.photo;
    photo.alt = item.alt;
    memoryDate.textContent = item.date;
    memoryTitle.textContent = item.title;
    memoryStory.textContent = item.story;
    modal.classList.add('open');
}

function closeMemory() {
    modal.classList.remove('open');
}

function stepMemory(direction) {
    if (!memories.length) return;
    openMemory((currentMemoryIndex + direction + memories.length) % memories.length);
}

constCanvas.addEventListener('click', (event) => {
    if (currentPage !== 2 || navigating) return;
    const rect = constCanvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = (event.clientX - rect.left) * (width / rect.width);
    const y = (event.clientY - rect.top) * (height / rect.height);

    for (const node of constellationNodes) {
        if (Math.hypot(x - node.x, y - node.y) <= 36) {
            playSfx('star', () => synthStar(node.id), 1 + node.id * 0.1);
            openMemory(node.id);
            break;
        }
    }
});

modal.addEventListener('click', (event) => {
    if (event.target === modal) closeMemory();
});

const toast = $('#wish-toast');
const toastQuote = $('#wish-toast-quote');
let toastTimer = null;

function makeWish() {
    spawnShootingStar();
    setTimeout(spawnShootingStar, 220);

    if (wishes.length) {
        toastQuote.textContent = wishes[Math.floor(Math.random() * wishes.length)];
    }

    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
}

const revealThreshold = 0.35;
const brushRadius = 28;
const markReach = 18;
const cellSize = 12;

let isScratching = false;
let revealed = false;
let scratchCols = 0;
let scratchRows = 0;
let scratchCells = new Uint8Array(0);
let scratchCleared = 0;

function markCells(x, y) {
    const c0 = Math.max(0, Math.floor((x - markReach) / cellSize));
    const c1 = Math.min(scratchCols - 1, Math.floor((x + markReach) / cellSize));
    const r0 = Math.max(0, Math.floor((y - markReach) / cellSize));
    const r1 = Math.min(scratchRows - 1, Math.floor((y + markReach) / cellSize));

    for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            const index = r * scratchCols + c;
            if (scratchCells[index]) continue;
            const dx = (c + 0.5) * cellSize - x;
            const dy = (r + 0.5) * cellSize - y;
            if (dx * dx + dy * dy <= markReach * markReach) {
                scratchCells[index] = 1;
                scratchCleared++;
            }
        }
    }
}

function revealScratch() {
    revealed = true;
    isScratching = false;
    scratchCanvas.style.transition = 'opacity 0.6s ease';
    scratchCanvas.style.opacity = '0';
    scratchCanvas.style.pointerEvents = 'none';
}

function initScratch() {
    const box = scratchCanvas.parentElement;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    if (!w || !h) return;

    fitCanvas(scratchCanvas, scratchCtx, w, h);
    revealed = false;
    scratchCols = Math.ceil(w / cellSize);
    scratchRows = Math.ceil(h / cellSize);
    scratchCells = new Uint8Array(scratchCols * scratchRows);
    scratchCleared = 0;
    scratchCanvas.style.transition = 'none';
    scratchCanvas.style.opacity = '1';
    scratchCanvas.style.pointerEvents = 'auto';

    scratchCtx.globalCompositeOperation = 'source-over';
    scratchCtx.fillStyle = coverColor;
    scratchCtx.fillRect(0, 0, w, h);

    const dust = tierIndex > 0 ? 60 : 120;
    for (let i = 0; i < dust; i++) {
        scratchCtx.beginPath();
        scratchCtx.arc(
            Math.random() * w,
            Math.random() * h,
            Math.random() * 1.4 + 0.4,
            0,
            Math.PI * 2
        );
        scratchCtx.fillStyle = `rgba(${starRgb}, ${0.05 + Math.random() * 0.1})`;
        scratchCtx.fill();
    }

    scratchCtx.font = '500 13px Figtree, system-ui, sans-serif';
    scratchCtx.fillStyle = mutedColor;
    scratchCtx.textAlign = 'center';
    scratchCtx.fillText(scratchCanvas.dataset.label || '', w / 2, h / 2);
}

function eraseDust(clientX, clientY) {
    if (revealed) return;
    const rect = scratchCanvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = (clientX - rect.left) * (scratchCanvas.offsetWidth / rect.width);
    const y = (clientY - rect.top) * (scratchCanvas.offsetHeight / rect.height);

    scratchCtx.globalCompositeOperation = 'destination-out';
    const brush = scratchCtx.createRadialGradient(x, y, 4, x, y, brushRadius);
    brush.addColorStop(0, 'rgba(0, 0, 0, 1)');
    brush.addColorStop(1, 'rgba(0, 0, 0, 0)');
    scratchCtx.fillStyle = brush;
    scratchCtx.beginPath();
    scratchCtx.arc(x, y, brushRadius, 0, Math.PI * 2);
    scratchCtx.fill();

    markCells(x, y);
    if (scratchCells.length && scratchCleared / scratchCells.length >= revealThreshold) revealScratch();
}

scratchCanvas.addEventListener('mousedown', (event) => {
    isScratching = true;
    eraseDust(event.clientX, event.clientY);
});
window.addEventListener('mousemove', (event) => {
    if (isScratching) eraseDust(event.clientX, event.clientY);
});
window.addEventListener('mouseup', () => {
    isScratching = false;
});

scratchCanvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    isScratching = true;
    if (event.touches[0]) eraseDust(event.touches[0].clientX, event.touches[0].clientY);
}, { passive: false });
scratchCanvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    if (isScratching && event.touches[0]) eraseDust(event.touches[0].clientX, event.touches[0].clientY);
}, { passive: false });
scratchCanvas.addEventListener('touchend', () => {
    isScratching = false;
});

function replayJourney() {
    connectedStars.clear();
    starCounter.textContent = '0';
    hint.classList.remove('done');
    navigateToPage(1);
}

const actions = {
    wish: makeWish,
    close: closeMemory,
    prev: () => stepMemory(-1),
    next: () => stepMemory(1),
    'reset-scratch': initScratch,
    replay: replayJourney
};

document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-goto], [data-action]');
    if (!trigger) return;
    if (trigger.dataset.goto) navigateToPage(Number(trigger.dataset.goto));
    const action = actions[trigger.dataset.action];
    if (action) action();
});

let resizeTimer = 0;

window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        const widthChanged = Math.abs(window.innerWidth - width) > 1;
        resizeAllCanvases();
        initBackgroundStars();
        if (currentPage === 3 && widthChanged) initScratch();
    }, 160);
});

resizeAllCanvases();
initBackgroundStars();
requestAnimationFrame(renderLoop);