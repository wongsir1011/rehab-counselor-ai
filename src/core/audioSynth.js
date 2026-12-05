// RehabCounselor AI - Web Audio API Synth & Confetti Effects
import { state } from "./state.js";
import { prefersReducedMotion } from "./a11y.js";

export const AudioSynth = {
  ctx: null,
  initContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  },
  playClick() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(150, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch (e) {
      console.warn("Web Audio click sound failed:", e);
    }
  },
  playSuccess() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const notes = [523.25, 659.25, 783.99, 1046.50];
      notes.forEach((freq, index) => {
        const timeOffset = index * 0.08;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime + timeOffset);
        gain.gain.setValueAtTime(0.06, ctx.currentTime + timeOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + timeOffset + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + timeOffset);
        osc.stop(ctx.currentTime + timeOffset + 0.25);
      });
    } catch (e) {
      console.warn("Web Audio success sound failed:", e);
    }
  },
  playError() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(100, ctx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(600, ctx.currentTime);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) {
      console.warn("Web Audio error sound failed:", e);
    }
  },
  playUnlock() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(300, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.55);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } catch (e) {
      console.warn("Web Audio unlock sound failed:", e);
    }
  },
  playWarning() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = "sawtooth";
      osc2.type = "sawtooth";
      osc1.frequency.setValueAtTime(150, ctx.currentTime);
      osc2.frequency.setValueAtTime(153, ctx.currentTime); // detune effect
      osc1.frequency.linearRampToValueAtTime(80, ctx.currentTime + 0.65);
      osc2.frequency.linearRampToValueAtTime(82, ctx.currentTime + 0.65);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.65);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + 0.65);
      osc2.stop(ctx.currentTime + 0.65);
    } catch (e) {
      console.warn("Web Audio warning sound failed:", e);
    }
  },
  playSigh() {
    if (!state.soundEnabled) return;
    try {
      this.initContext();
      const ctx = this.ctx;
      const bufferSize = ctx.sampleRate * 0.35; // 0.35s sigh
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(350, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(150, ctx.currentTime + 0.35);
      filter.Q.setValueAtTime(1.0, ctx.currentTime);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.08); // fade in
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35); // fade out
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
      noise.stop(ctx.currentTime + 0.35);
    } catch (e) {
      console.warn("Web Audio playSigh failed:", e);
    }
  }
};


export function triggerConfetti(x, y) {
  if (prefersReducedMotion()) return;
  const colors = ["#ff6b6b", "#4dadf7", "#51cf66", "#fcc419", "#ae3ec9", "#20c997", "#06b6d4"];
  const parent = document.body;
  
  for (let i = 0; i < 30; i++) {
    const p = document.createElement("div");
    p.className = "particle-dot";
    p.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    
    // Spread in standard circular burst with slight gravity bias
    const angle = Math.random() * Math.PI * 2;
    const velocity = 40 + Math.random() * 70;
    const dx = Math.cos(angle) * velocity;
    const dy = Math.sin(angle) * velocity - 25; // upwards bias
    
    p.style.setProperty("--dx", `${dx}px`);
    p.style.setProperty("--dy", `${dy}px`);
    
    parent.appendChild(p);
    setTimeout(() => p.remove(), 1200);
  }
}

/* ==========================================================================
   View 2: Theory Hub (ACT, MI, ICF) with Premium Sub-Tab Architecture
   ========================================================================== */

export function triggerConfettiAtCenter() {
  if (prefersReducedMotion()) return;
  const x = window.innerWidth / 2;
  const y = window.innerHeight / 2 + window.scrollY;
  
  for (let i = 0; i < 50; i++) {
    const p = document.createElement("div");
    p.className = "particle-dot";
    
    const colors = ["var(--accent-purple)", "var(--accent-cyan)", "var(--accent-green)", "var(--accent-amber)", "var(--accent-rose)", "#6366f1"];
    const color = colors[Math.floor(Math.random() * colors.length)];
    p.style.backgroundColor = color;
    p.style.boxShadow = `0 0 8px ${color}`;
    
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 6;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed - 1.5;
    
    let px = x;
    let py = y;
    
    document.body.appendChild(p);
    
    let ticks = 0;
    const maxTicks = 40 + Math.random() * 25;
    
    function updateParticle() {
      px += vx;
      py += vy + 0.12; // gravity
      
      p.style.left = `${px}px`;
      p.style.top = `${py}px`;
      p.style.opacity = (maxTicks - ticks) / maxTicks;
      p.style.transform = `scale(${(maxTicks - ticks) / maxTicks})`;
      
      ticks++;
      if (ticks < maxTicks) {
        requestAnimationFrame(updateParticle);
      } else {
        p.remove();
      }
    }
    requestAnimationFrame(updateParticle);
  }
}
