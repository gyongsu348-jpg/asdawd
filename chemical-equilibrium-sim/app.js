// --- Simulation Configuration & State ---
const CONFIG = {
  Kc: 0.50,               // Equilibrium Constant (K_c)
  V: 100,                 // Volume scale factor for concentration
  P_diss: 0.003,          // Base dissociation probability per frame (N2O4 -> 2 NO2)
  P_assoc: 0.18,          // Association probability upon collision (2 NO2 -> N2O4)
  massNO2: 1.0,           // Relative mass of NO2
  massN2O4: 2.0,          // Relative mass of N2O4 (dimer)
  radiusNO2: 6,           // Particle radius for NO2
  radiusN2O4: 11,         // Particle radius for N2O4
  maxParticles: 150,      // Precautionary limit
  initialN2O4: 20,        // Start with some N2O4
  initialNO2: 15,         // Start with some NO2
  injectionCount: 8,      // Particles injected per syringe press
  extractionCount: 8,     // Particles removed per syringe suction
  targetFPS: 60
};

let simState = {
  isPaused: false,
  speedMultiplier: 1.0,
  particles: [],
  history: [],            // Concentration chart history
  historyMaxSize: 150,
  tickCount: 0,
  equilibriumThreshold: 0.15, // Tolerance for equilibrium needle
  syringeCooldowns: {
    n2o4: false,
    no2: false
  }
};

// --- DOM Elements ---
const chamberCanvas = document.getElementById('chamber-canvas');
const ctx = chamberCanvas.getContext('2d');
const chartCanvas = document.getElementById('chart-canvas');
const chartCtx = chartCanvas.getContext('2d');

const countN2O4El = document.getElementById('count-n2o4');
const countNO2El = document.getElementById('count-no2');
const valQEl = document.getElementById('val-q');
const valKEl = document.getElementById('val-k');
const gaugePtrEl = document.getElementById('gauge-ptr');
const shiftExplanationEl = document.getElementById('shift-explanation');
const statusBadgeEl = document.getElementById('equilibrium-status');

const plungerN2O4El = document.getElementById('plunger-n2o4');
const plungerNO2El = document.getElementById('plunger-no2');
const btnInjectN2O4 = document.getElementById('btn-inject-n2o4');
const btnExtractN2O4 = document.getElementById('btn-extract-n2o4');
const btnInjectNO2 = document.getElementById('btn-inject-no2');
const btnExtractNO2 = document.getElementById('btn-extract-no2');

const btnReset = document.getElementById('btn-reset');
const btnPause = document.getElementById('btn-pause');
const speedSlider = document.getElementById('speed-slider');
const speedValue = document.getElementById('speed-value');

// --- Particle Class Definition ---
class Particle {
  constructor(type, x, y, vx, vy) {
    this.type = type; // 'NO2' or 'N2O4'
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    
    // Set dimensions/mass based on type
    if (this.type === 'NO2') {
      this.radius = CONFIG.radiusNO2;
      this.mass = CONFIG.massNO2;
      this.color = '#ff9f43';
    } else {
      this.radius = CONFIG.radiusN2O4;
      this.mass = CONFIG.massN2O4;
      this.color = '#00f2fe';
    }
    this.dissociationCooldown = 20; // Prevent immediate dissociation upon spawn
  }

  update(width, height) {
    if (this.dissociationCooldown > 0) {
      this.dissociationCooldown--;
    }

    // Move
    this.x += this.vx * simState.speedMultiplier;
    this.y += this.vy * simState.speedMultiplier;

    // Wall bounces (elastic)
    if (this.x - this.radius < 0) {
      this.x = this.radius;
      this.vx = -this.vx;
    } else if (this.x + this.radius > width) {
      this.x = width - this.radius;
      this.vx = -this.vx;
    }

    if (this.y - this.radius < 0) {
      this.y = this.radius;
      this.vy = -this.vy;
    } else if (this.y + this.radius > height) {
      this.y = height - this.radius;
      this.vy = -this.vy;
    }
  }

  draw(context) {
    context.save();
    
    if (this.type === 'NO2') {
      // Draw NO2: Solid brown-orange sphere with a soft glowing halo
      const grad = context.createRadialGradient(this.x, this.y, 1, this.x, this.y, this.radius);
      grad.addColorStop(0, '#ffbb7a');
      grad.addColorStop(0.6, '#e67e22');
      grad.addColorStop(1, '#b55d14');
      
      context.beginPath();
      context.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      context.fillStyle = grad;
      context.shadowColor = '#e67e22';
      context.shadowBlur = 8;
      context.fill();
    } else {
      // Draw N2O4: Beautiful dimer shape (two touching transparent circles with icy cyan border)
      context.strokeStyle = 'rgba(0, 242, 254, 0.85)';
      context.lineWidth = 1.5;
      context.fillStyle = 'rgba(0, 242, 254, 0.12)';
      context.shadowColor = '#00f2fe';
      context.shadowBlur = 10;
      
      // We calculate horizontal and vertical dimer orientations based on movement angle
      const angle = Math.atan2(this.vy, this.vx);
      const offset = 4.5; // distance of each monomer center from molecule center
      
      const mx1 = this.x + Math.cos(angle) * offset;
      const my1 = this.y + Math.sin(angle) * offset;
      const mx2 = this.x - Math.cos(angle) * offset;
      const my2 = this.y - Math.sin(angle) * offset;
      
      context.beginPath();
      context.arc(mx1, my1, CONFIG.radiusNO2 + 1, 0, Math.PI * 2);
      context.arc(mx2, my2, CONFIG.radiusNO2 + 1, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    
    context.restore();
  }
}

// --- Initialize Simulation ---
function init() {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  
  // Set default state values
  valKEl.textContent = CONFIG.Kc.toFixed(2);
  
  // Spawn initial particles
  spawnInitialParticles();
  
  // Setup interactive tabs
  setupTabs();
  
  // Setup input listeners
  setupInputs();
  
  // Start simulation loops
  requestAnimationFrame(loop);
}

function resizeCanvas() {
  // Fit canvas elements to their parent containers
  const rect = chamberCanvas.parentElement.getBoundingClientRect();
  chamberCanvas.width = rect.width;
  chamberCanvas.height = rect.height;
  
  const chartRect = chartCanvas.parentElement.getBoundingClientRect();
  chartCanvas.width = chartRect.width;
  chartCanvas.height = 130;
}

function spawnInitialParticles() {
  simState.particles = [];
  
  const w = chamberCanvas.width;
  const h = chamberCanvas.height;
  
  // Spawn initial N2O4 (cyan dimers)
  for (let i = 0; i < CONFIG.initialN2O4; i++) {
    const r = CONFIG.radiusN2O4;
    const x = r + Math.random() * (w - 2 * r);
    const y = r + Math.random() * (h - 2 * r);
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.0 + Math.random() * 1.5;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    simState.particles.push(new Particle('N2O4', x, y, vx, vy));
  }
  
  // Spawn initial NO2 (brown spheres)
  for (let i = 0; i < CONFIG.initialNO2; i++) {
    const r = CONFIG.radiusNO2;
    const x = r + Math.random() * (w - 2 * r);
    const y = r + Math.random() * (h - 2 * r);
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.8 + Math.random() * 1.8;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    simState.particles.push(new Particle('NO2', x, y, vx, vy));
  }
}

// --- Physics Engine & Reaction Logic ---
function updatePhysics() {
  const w = chamberCanvas.width;
  const h = chamberCanvas.height;
  const particles = simState.particles;
  
  // 1. Update positions and boundary reflections
  particles.forEach(p => p.update(w, h));
  
  // 2. Resolve particle collisions and association (2 NO2 -> N2O4)
  for (let i = 0; i < particles.length; i++) {
    for (let j = i + 1; j < particles.length; j++) {
      const p1 = particles[i];
      const p2 = particles[j];
      
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = p1.radius + p2.radius;
      
      if (dist < minDist) {
        // Collision detected!
        
        // CASE A: Both are NO2 - potential association
        if (p1.type === 'NO2' && p2.type === 'NO2') {
          if (Math.random() < CONFIG.P_assoc && particles.length < CONFIG.maxParticles) {
            // Combine! Remove p1 & j, spawn N2O4 at center of mass
            const cx = (p1.x + p2.x) / 2;
            const cy = (p1.y + p2.y) / 2;
            const cvx = (p1.vx * p1.mass + p2.vx * p2.mass) / (p1.mass + p2.mass);
            const cvy = (p1.vy * p1.mass + p2.vy * p2.mass) / (p1.mass + p2.mass);
            
            // Spawn N2O4 dimer
            const dimer = new Particle('N2O4', cx, cy, cvx, cvy);
            
            // Delete particles (careful with indices)
            particles.splice(j, 1);
            particles.splice(i, 1);
            particles.push(dimer);
            
            // Break inner loop and decrement outer to align index
            i--;
            break;
          }
        }
        
        // Otherwise, resolve standard elastic bounce
        resolveElasticCollision(p1, p2, dx, dy, dist);
      }
    }
  }
  
  // 3. Resolve N2O4 Dissociation (N2O4 -> 2 NO2)
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (p.type === 'N2O4' && p.dissociationCooldown === 0) {
      if (Math.random() < CONFIG.P_diss) {
        // Dissociate!
        // Split dimer along a random axis into two monomer NO2 spheres
        const splitAngle = Math.random() * Math.PI * 2;
        const distOffset = CONFIG.radiusNO2 + 3; // Push them slightly apart
        
        const x1 = p.x + Math.cos(splitAngle) * distOffset;
        const y1 = p.y + Math.sin(splitAngle) * distOffset;
        const x2 = p.x - Math.cos(splitAngle) * distOffset;
        const y2 = p.y - Math.sin(splitAngle) * distOffset;
        
        // Add random ejecting velocity perpendicular or aligned with split angle
        const speed = 2.0; 
        const vx1 = p.vx + Math.cos(splitAngle) * speed;
        const vy1 = p.vy + Math.sin(splitAngle) * speed;
        const vx2 = p.vx - Math.cos(splitAngle) * speed;
        const vy2 = p.vy - Math.sin(splitAngle) * speed;
        
        const m1 = new Particle('NO2', x1, y1, vx1, vy1);
        const m2 = new Particle('NO2', x2, y2, vx2, vy2);
        
        // Remove N2O4, add two NO2
        particles.splice(i, 1);
        particles.push(m1, m2);
        i--; // Align index
      }
    }
  }
}

// Elastic collision response math
function resolveElasticCollision(p1, p2, dx, dy, dist) {
  // Normal vector
  const nx = dx / dist;
  const ny = dy / dist;
  
  // Tangent vector
  const tx = -ny;
  const ty = nx;
  
  // Project velocities onto normal and tangent vectors
  const v1n = p1.vx * nx + p1.vy * ny;
  const v1t = p1.vx * tx + p1.vy * ty;
  const v2n = p2.vx * nx + p2.vy * ny;
  const v2t = p2.vx * tx + p2.vy * ty;
  
  // Calculate new normal velocities (conservation of momentum)
  const m1 = p1.mass;
  const m2 = p2.mass;
  const v1nPrime = (v1n * (m1 - m2) + 2 * m2 * v2n) / (m1 + m2);
  const v2nPrime = (v2n * (m2 - m1) + 2 * m1 * v1n) / (m1 + m2);
  
  // Convert scalar normal/tangent velocities back into cartesian vectors
  p1.vx = v1nPrime * nx + v1t * tx;
  p1.vy = v1nPrime * ny + v1t * ty;
  p2.vx = v2nPrime * nx + v2t * tx;
  p2.vy = v2nPrime * ny + v2t * ty;
  
  // Separate particles to prevent overlapping sticking
  const overlap = (p1.radius + p2.radius - dist) / 2;
  p1.x -= overlap * nx;
  p1.y -= overlap * ny;
  p2.x += overlap * nx;
  p2.y += overlap * ny;
}

// --- Draw Functions ---
function drawChamber() {
  const w = chamberCanvas.width;
  const h = chamberCanvas.height;
  
  // Count counts
  const no2Count = simState.particles.filter(p => p.type === 'NO2').length;
  
  // Render background color proportional to NO2 concentration (reddish-brown)
  // Max cap at 100 molecules for visual brown opacity saturation
  const opacity = Math.min(0.85, no2Count / 90);
  ctx.fillStyle = `rgba(87, 36, 12, ${opacity * 0.8})`; // Brownish red
  ctx.fillRect(0, 0, w, h);
  
  // Add subtle grid pattern
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = 1;
  const gridSize = 40;
  for (let x = 0; x < w; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  
  // Render all particles
  simState.particles.forEach(p => p.draw(ctx));
}

// --- HUD & Analytical Updates ---
function updateHUD() {
  const particles = simState.particles;
  const n2o4 = particles.filter(p => p.type === 'N2O4').length;
  const no2 = particles.filter(p => p.type === 'NO2').length;
  
  countN2O4El.textContent = n2o4;
  countNO2El.textContent = no2;
  
  // Calculate Q = [NO2]^2 / [N2O4]
  // Concentrations defined as count / volume
  const concN2O4 = n2o4 / CONFIG.V;
  const concNO2 = no2 / CONFIG.V;
  
  let Q = 0;
  if (concN2O4 > 0) {
    Q = (concNO2 * concNO2) / concN2O4;
  } else {
    Q = concNO2 > 0 ? 999.0 : 0.0; // Avoid Division by Zero
  }
  
  valQEl.textContent = Q.toFixed(3);
  
  // Update gauge pointer
  updateGauge(Q, CONFIG.Kc);
  
  // Update status badge & descriptions
  updateStatus(Q, CONFIG.Kc);
  
  // Save history for chart plotting
  simState.tickCount++;
  if (simState.tickCount % 6 === 0) { // Logging every ~100ms
    simState.history.push({ concNO2, concN2O4, Q });
    if (simState.history.length > simState.historyMaxSize) {
      simState.history.shift();
    }
    drawChart();
  }
}

function updateGauge(Q, K) {
  // Map log10(Q/K) to a percentage slider position from 5% to 95%
  if (Q === 0) {
    gaugePtrEl.style.left = '5%';
    return;
  }
  const ratio = Q / K;
  const logRatio = Math.log10(ratio); // Center is log10(1) = 0
  
  // Scale factor: logRatio of -1.0 (Q is 10x smaller) maps to 5%
  // logRatio of +1.0 (Q is 10x larger) maps to 95%
  let percent = 50 + (logRatio * 45);
  percent = Math.max(5, Math.min(95, percent));
  
  gaugePtrEl.style.left = `${percent}%`;
}

function updateStatus(Q, K) {
  const ratio = Q / K;
  
  // Reset classes
  statusBadgeEl.className = 'status-badge';
  
  if (Math.abs(1 - ratio) < simState.equilibriumThreshold) {
    statusBadgeEl.textContent = '평형 상태';
    shiftExplanationEl.textContent = '계가 현재 동적 평형 상태에 도달해 있습니다. (정반응 속도 = 역반응 속도)';
  } else if (Q < K) {
    statusBadgeEl.textContent = '정반응 우세 (우측 이동)';
    statusBadgeEl.classList.add('shifting-forward');
    shiftExplanationEl.innerHTML = '반응지수 $Q < K_c$입니다. 계는 $NO_2$를 보충하고 $N_2O_4$를 감소시키는 <strong>정반응($\\rightarrow$) 방향으로 평형을 이동</strong>시킵니다.';
  } else {
    statusBadgeEl.textContent = '역반응 우세 (좌측 이동)';
    statusBadgeEl.classList.add('shifting-reverse');
    shiftExplanationEl.innerHTML = '반응지수 $Q > K_c$입니다. 계는 과잉 공급된 $NO_2$를 소모하고 $N_2O_4$를 생성하는 <strong>역반응($\\leftarrow$) 방향으로 평형을 이동</strong>시킵니다.';
  }
  
  // Re-run MathJax rendering on updated text if available
  if (window.MathJax && window.MathJax.typesetPromise) {
    window.MathJax.typesetPromise([shiftExplanationEl]);
  }
}

// --- Scrolling Line Chart ---
function drawChart() {
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  chartCtx.clearRect(0, 0, w, h);
  
  const history = simState.history;
  if (history.length < 2) return;
  
  // Draw Chart Background grid
  chartCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  chartCtx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (h / 4) * i;
    chartCtx.beginPath();
    chartCtx.moveTo(0, y);
    chartCtx.lineTo(w, y);
    chartCtx.stroke();
  }
  
  // Find max value in history to scale dynamically
  let maxVal = 1.0;
  history.forEach(d => {
    maxVal = Math.max(maxVal, d.concNO2, d.concN2O4, d.Q < 3.0 ? d.Q : 0); // Cap Q scaling representation
  });
  maxVal *= 1.15; // padding
  
  const getX = (index) => (index / (simState.historyMaxSize - 1)) * w;
  const getY = (val) => h - (val / maxVal) * (h - 20) - 10;
  
  // 1. Draw N2O4 Line
  chartCtx.strokeStyle = '#00d2ff';
  chartCtx.lineWidth = 2;
  chartCtx.beginPath();
  chartCtx.moveTo(getX(0), getY(history[0].concN2O4));
  for (let i = 1; i < history.length; i++) {
    chartCtx.lineTo(getX(i), getY(history[i].concN2O4));
  }
  chartCtx.stroke();
  
  // 2. Draw NO2 Line
  chartCtx.strokeStyle = '#e67e22';
  chartCtx.lineWidth = 2;
  chartCtx.beginPath();
  chartCtx.moveTo(getX(0), getY(history[0].concNO2));
  for (let i = 1; i < history.length; i++) {
    chartCtx.lineTo(getX(i), getY(history[i].concNO2));
  }
  chartCtx.stroke();
  
  // 3. Draw Q Line (Thinner dashed)
  chartCtx.strokeStyle = '#e84393';
  chartCtx.lineWidth = 1.5;
  chartCtx.setLineDash([3, 3]);
  chartCtx.beginPath();
  chartCtx.moveTo(getX(0), getY(history[0].Q));
  for (let i = 1; i < history.length; i++) {
    chartCtx.lineTo(getX(i), getY(history[i].Q));
  }
  chartCtx.stroke();
  chartCtx.setLineDash([]); // Reset
  
  // Draw Equilibrium constant K line (dashed green)
  chartCtx.strokeStyle = 'rgba(46, 204, 113, 0.4)';
  chartCtx.lineWidth = 1;
  chartCtx.setLineDash([5, 5]);
  const yK = getY(CONFIG.Kc);
  chartCtx.beginPath();
  chartCtx.moveTo(0, yK);
  chartCtx.lineTo(w, yK);
  chartCtx.stroke();
  chartCtx.setLineDash([]);
}

// --- Inputs & Controls ---
function setupInputs() {
  // Syringe Operations
  btnInjectN2O4.addEventListener('click', () => injectGas('N2O4'));
  btnExtractN2O4.addEventListener('click', () => extractGas('N2O4'));
  btnInjectNO2.addEventListener('click', () => injectGas('NO2'));
  btnExtractNO2.addEventListener('click', () => extractGas('NO2'));
  
  // Plunger drags (simulated clicking on syringe plunger)
  plungerN2O4El.addEventListener('click', () => injectGas('N2O4'));
  plungerNO2El.addEventListener('click', () => injectGas('NO2'));
  
  // Playback Operations
  btnReset.addEventListener('click', resetSimulation);
  btnPause.addEventListener('click', togglePause);
  
  // Speed Control
  speedSlider.addEventListener('input', (e) => {
    simState.speedMultiplier = parseFloat(e.target.value);
    speedValue.textContent = `${simState.speedMultiplier.toFixed(1)}x`;
  });
}

function injectGas(type) {
  const w = chamberCanvas.width;
  const h = chamberCanvas.height;
  
  // Trigger Plunger Animation & Flash Glow
  if (type === 'N2O4') {
    if (simState.syringeCooldowns.n2o4) return;
    simState.syringeCooldowns.n2o4 = true;
    
    // Plunger push animation
    plungerN2O4El.style.transform = 'translateY(0px)';
    const glow = document.getElementById('glow-n2o4');
    glow.classList.add('glow-pulse');
    
    setTimeout(() => {
      plungerN2O4El.style.transform = 'translateY(-80px)';
      glow.classList.remove('glow-pulse');
      simState.syringeCooldowns.n2o4 = false;
    }, 850);
    
    // Spawn new N2O4 particles from the left nozzle flying rightward
    for (let i = 0; i < CONFIG.injectionCount; i++) {
      if (simState.particles.length >= CONFIG.maxParticles) break;
      const x = CONFIG.radiusN2O4 + 10 + Math.random() * 15;
      const y = h * 0.4 + Math.random() * (h * 0.2); // near nozzle
      const vx = 2.0 + Math.random() * 2.5; // fly right
      const vy = -1.0 + Math.random() * 2.0;
      simState.particles.push(new Particle('N2O4', x, y, vx, vy));
    }
  } else {
    if (simState.syringeCooldowns.no2) return;
    simState.syringeCooldowns.no2 = true;
    
    // Plunger push animation
    plungerNO2El.style.transform = 'translateY(0px)';
    const glow = document.getElementById('glow-no2');
    glow.classList.add('glow-pulse');
    
    setTimeout(() => {
      plungerNO2El.style.transform = 'translateY(-80px)';
      glow.classList.remove('glow-pulse');
      simState.syringeCooldowns.no2 = false;
    }, 850);
    
    // Spawn new NO2 particles from the right nozzle flying leftward
    for (let i = 0; i < CONFIG.injectionCount; i++) {
      if (simState.particles.length >= CONFIG.maxParticles) break;
      const x = w - CONFIG.radiusNO2 - 10 - Math.random() * 15;
      const y = h * 0.4 + Math.random() * (h * 0.2); // near nozzle
      const vx = -(2.0 + Math.random() * 2.5); // fly left
      const vy = -1.0 + Math.random() * 2.0;
      simState.particles.push(new Particle('NO2', x, y, vx, vy));
    }
  }
}

function extractGas(type) {
  // Syringe pull plunger animation
  if (type === 'N2O4') {
    if (simState.syringeCooldowns.n2o4) return;
    simState.syringeCooldowns.n2o4 = true;
    
    plungerN2O4El.style.transform = 'translateY(-110px)'; // pull out further
    setTimeout(() => {
      plungerN2O4El.style.transform = 'translateY(-80px)';
      simState.syringeCooldowns.n2o4 = false;
    }, 850);
  } else {
    if (simState.syringeCooldowns.no2) return;
    simState.syringeCooldowns.no2 = true;
    
    plungerNO2El.style.transform = 'translateY(-110px)'; // pull out further
    setTimeout(() => {
      plungerNO2El.style.transform = 'translateY(-80px)';
      simState.syringeCooldowns.no2 = false;
    }, 850);
  }
  
  // Extract particles: filter out a certain count of the target particle type
  let countRemoved = 0;
  simState.particles = simState.particles.filter(p => {
    if (p.type === type && countRemoved < CONFIG.extractionCount) {
      countRemoved++;
      return false; // remove
    }
    return true; // keep
  });
}

function resetSimulation() {
  spawnInitialParticles();
  simState.history = [];
  simState.tickCount = 0;
  drawChart();
}

function togglePause() {
  simState.isPaused = !simState.isPaused;
  if (simState.isPaused) {
    btnPause.textContent = '재개';
    btnPause.classList.add('btn-secondary');
  } else {
    btnPause.textContent = '일시정지';
    btnPause.classList.remove('btn-secondary');
  }
}

// --- Tab System ---
function setupTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      
      tabBtns.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));
      
      btn.classList.add('active');
      document.getElementById(tabId).classList.add('active');
    });
  });
}

// --- Main Loop ---
function loop() {
  if (!simState.isPaused) {
    // Canvas dimensions check to avoid stretching
    ctx.clearRect(0, 0, chamberCanvas.width, chamberCanvas.height);
    
    updatePhysics();
    drawChamber();
    updateHUD();
  } else {
    // If paused, just redraw current state to support scaling on resize
    ctx.clearRect(0, 0, chamberCanvas.width, chamberCanvas.height);
    drawChamber();
  }
  
  requestAnimationFrame(loop);
}

// Start everything
window.onload = init;
