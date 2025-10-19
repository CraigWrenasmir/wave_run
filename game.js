/*
 * Wave Run Game
 *
 * This script implements a simple first‑person style beach runner. The
 * player runs towards the ocean and back to the shore, grabbing number
 * blocks to accumulate points while avoiding incoming waves. Once the
 * player reaches 10 points they win, otherwise they lose if hit by a
 * wave. Everything is drawn using the HTML5 canvas and plain
 * JavaScript to keep the art style clean and minimalist.
 */

/* global window, document, requestAnimationFrame, cancelAnimationFrame */

(function () {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const uiDiv = document.getElementById('ui');

  // Game settings
  const horizonRatio = 0.35; // position of the horizon relative to screen height
  const maxDepth = 200; // furthest distance objects can appear
  // The horizontal range of the world. Objects can spawn within [-maxX, maxX].
  // Reduced from 10 to 5 to ensure objects remain visible on screen with the
  // perspective scaling used in worldToScreen().
  const maxX = 5;
  const spawnBlockInterval = 2000; // ms between number block spawns
  // Wave cycle settings. Instead of discrete waves rolling up the beach,
  // we simulate a single tide line that oscillates between near and far
  // positions. The player must run forward when the tide is out and
  // retreat before it returns.
  const wavePeriod = 8; // seconds for a full in/out cycle
  const minWaveDist = 30; // closest the water comes to the shore (units)
  const maxWaveDist = maxDepth; // furthest the water recedes (units)
  const playerSpeedX = 7; // units per second horizontal
  const playerSpeedZ = 40; // units per second forward/backwards

  // Jump configuration
  const jumpDuration = 0.8; // seconds the jump lasts


  let lastTime = 0;
  let blockSpawnTimer = 0;
  let animationId = null;

  // Keyboard state
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    // start game on space or enter
    if (game.state === 'start' && (e.code === 'Space' || e.code === 'Enter')) {
      game.start();
    }
    // restart on space in end states
    if ((game.state === 'won' || game.state === 'lost') && (e.code === 'Space' || e.code === 'Enter')) {
      game.reset();
    }

    // jump during gameplay
    if (game.state === 'playing' && e.code === 'Space') {
      game.player.jump();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  /**
   * Convert world coordinates (relative to the player) into screen coordinates
   * using a simple perspective projection. Objects that are further away
   * (larger z) appear closer to the horizon line and narrower along the x axis.
   * @param {number} x world x coordinate relative to player
   * @param {number} z world z coordinate relative to player
   * @returns {{x: number, y: number, scale: number}} screen coordinates and scale
   */
  function worldToScreen(x, z) {
    // clamp z to the [0, maxDepth] range to avoid extreme values
    const clampedZ = Math.max(0, Math.min(maxDepth, z));
    const horizonY = canvas.height * horizonRatio;
    // interpolation factor: 1 when object is at player's position, 0 at max depth
    const t = 1 - clampedZ / maxDepth;
    // vertical position transitions between horizon and bottom based on depth
    const y = horizonY + (canvas.height - horizonY) * t;
    // horizontal spread: objects closer to the player appear further from center
    // scale x proportionally to t and to screen width divided by twice the world range
    const xScale = canvas.width / (2 * maxX);
    const xPix = canvas.width / 2 + x * xScale * t;
    // scale used for object size; small baseline plus growth when closer
    const scale = 0.5 + 1.5 * t;
    return { x: xPix, y: y, scale: scale };
  }

  /**
   * Generate a random integer between min and max inclusive.
   * @param {number} min 
   * @param {number} max 
   * @returns {number}
   */
  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  class Player {
    constructor() {
      this.x = 0;
      this.z = 10; // start a bit back from shoreline
      this.score = 0;

      // jumping state
      this.isJumping = false;
      this.jumpTime = 0;
    }
    update(dt) {
      // update jump timer
      if (this.isJumping) {
        this.jumpTime += dt;
        if (this.jumpTime >= jumpDuration) {
          this.isJumping = false;
          this.jumpTime = 0;
        }
      }
      // horizontal movement
      let dx = 0;
      if (keys['ArrowLeft'] || keys['KeyA']) dx -= 1;
      if (keys['ArrowRight'] || keys['KeyD']) dx += 1;
      this.x += dx * playerSpeedX * dt;
      // clamp horizontal position
      this.x = Math.max(-maxX, Math.min(maxX, this.x));

      // forward/backwards movement
      let dz = 0;
      if (keys['ArrowUp'] || keys['KeyW']) dz += 1;
      if (keys['ArrowDown'] || keys['KeyS']) dz -= 1;
      this.z += dz * playerSpeedZ * dt;
      // clamp depth: cannot go beyond 0 (shoreline) or too far into sea
      this.z = Math.max(1, Math.min(maxDepth - 10, this.z));
    }
    addScore(v) {
      this.score += v;
      if (this.score >= 10) {
        game.win();
      }
    }

    jump() {
      // start a new jump if currently grounded
      if (!this.isJumping) {
        this.isJumping = true;
        this.jumpTime = 0;
      }
    }
  }

  class Block {
    constructor(value) {
      // random horizontal coordinate within bounds
      this.x = (Math.random() * 2 - 1) * maxX;
      // spawn between near and mid‑distance so blocks are visible and reachable
      this.z = randInt(20, maxDepth - 40);
      this.value = value;
      this.collected = false;
    }
    update(dt) {
      // blocks do not move on their own
    }
    draw() {
      if (this.collected) return;
      const relX = this.x - game.player.x;
      const relZ = this.z - game.player.z;
      if (relZ <= 0) return; // behind player
      const { x: sx, y: sy, scale: s } = worldToScreen(relX, relZ);
      const size = 20 * s;
      // draw block as a square with number
      ctx.fillStyle = '#f9c74f';
      ctx.strokeStyle = '#f9844a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(sx - size / 2, sy - size / 2, size, size);
      ctx.fill();
      ctx.stroke();
      // draw number
      ctx.fillStyle = '#2a9d8f';
      ctx.font = `${14 * s}px Arial Black`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.value, sx, sy);
    }
    tryCollect() {
      // check if block is near player (small relative z and x difference)
      const relX = this.x - game.player.x;
      const relZ = this.z - game.player.z;
      // within forward distance threshold and horizontal threshold
      if (relZ >= 0 && relZ < 10 && Math.abs(relX) < 2) {
        this.collected = true;
        game.player.addScore(this.value);
      }
    }
  }

// The Wave class was removed in favour of a single tide line. We leave this
// comment to explain that discrete wave objects are no longer used.

  class Game {
    constructor() {
      this.state = 'start';
      this.player = new Player();
      this.blocks = [];
      this.elapsed = 0;
      // time accumulator used to animate the tide going in and out
      this.waveTime = 0;
      this.waveFrontZ = maxWaveDist;
    }
    start() {
      this.state = 'playing';
      this.player = new Player();
      this.blocks = [];
      this.elapsed = 0;
      blockSpawnTimer = 0;
      // reset tide animation
      this.waveTime = 0;
      this.waveFrontZ = maxWaveDist;
      lastTime = performance.now();
      this.loop(lastTime);
    }
    reset() {
      this.state = 'start';
      uiDiv.innerHTML = renderStartScreen();
    }
    win() {
      this.state = 'won';
      cancelAnimationFrame(animationId);
      uiDiv.innerHTML = renderWinScreen(this.elapsed.toFixed(2));
    }
    lose() {
      this.state = 'lost';
      cancelAnimationFrame(animationId);
      uiDiv.innerHTML = renderLoseScreen(this.player.score);
    }
    loop(timestamp) {
      if (this.state !== 'playing') return;
      const dt = (timestamp - lastTime) / 1000;
      lastTime = timestamp;
      this.elapsed += dt;
      // update player
      this.player.update(dt);
      // update tide
      this.waveTime += dt;
      const cycle = (this.waveTime % wavePeriod) / wavePeriod;
      // progress oscillates between 0 and 1
      const progress = (Math.sin(cycle * 2 * Math.PI) + 1) / 2;
      this.waveFrontZ = minWaveDist + (maxWaveDist - minWaveDist) * progress;
      // spawn blocks periodically
      blockSpawnTimer += dt * 1000;
      if (blockSpawnTimer > spawnBlockInterval) {
        blockSpawnTimer = 0;
        // spawn value 1–3 blocks randomly
        const value = randInt(1, 3);
        this.blocks.push(new Block(value));
      }
      // update blocks and check collection
      for (const block of this.blocks) {
        block.update(dt);
        block.tryCollect();
      }
      // remove collected blocks
      this.blocks = this.blocks.filter((b) => !b.collected);

      // check if player has ventured into the water while tide is in
      if (!this.player.isJumping && this.player.z >= this.waveFrontZ) {
        this.lose();
        return;
      }
      // draw
      this.draw();
      // update UI overlay
      uiDiv.innerHTML = renderPlayingUI(this.player.score, this.elapsed);
      animationId = requestAnimationFrame((t) => this.loop(t));
    }
    draw() {
      // clear canvas
      ctx.fillStyle = '#87CEEB'; // sky color
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // draw sand gradient
      const horizonY = canvas.height * horizonRatio;
      const gradient = ctx.createLinearGradient(0, horizonY, 0, canvas.height);
      gradient.addColorStop(0, '#f5deb3');
      gradient.addColorStop(1, '#d2b48c');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, horizonY, canvas.width, canvas.height - horizonY);
      // draw horizon line
      ctx.strokeStyle = '#1976d2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(canvas.width, horizonY);
      ctx.stroke();

      // draw water and tidal crest
      drawWater(this.waveFrontZ);
      // draw blocks
      // sort objects by relative z so further ones draw first
      const objects = [];
      for (const block of this.blocks) {
        const relZ = block.z - this.player.z;
        if (relZ > 0) objects.push({ type: 'block', z: relZ, obj: block });
      }
      // sort by increasing z (farther first)
      objects.sort((a, b) => b.z - a.z);
      for (const item of objects) {
        if (item.type === 'block') item.obj.draw();
      }

      // draw player's arms to suggest first‑person perspective
      if (this.state === 'playing') {
        drawArms();
      }
    }
  }

  // UI rendering functions
  function renderStartScreen() {
    return `<div style="text-align:center;margin-top:20vh;color:#ffffff;text-shadow:1px 1px 4px #000;font-family:Arial, sans-serif;">
      <h1>Wave Run</h1>
      <p>Run along the shore and dash toward the ocean when the tide is out.</p>
      <p>Controls: use arrow keys or WASD to move. Press up/W to run toward the water and down/S to retreat. The tide constantly moves in and out from the horizon – don’t get caught in the surf!</p>
      <p>Collect blocks to reach <strong>10 points</strong> without being swallowed by the returning wave.</p>
      <p>Press <strong>Space</strong> or <strong>Enter</strong> to start.</p>
    </div>`;
  }

  function renderPlayingUI(score, elapsed) {
    return `<div style="font-family:Arial, sans-serif;color:#ffffff;text-shadow:1px 1px 2px #000;">
      <div>Score: <strong>${score}</strong> / 10</div>
      <div>Time: ${elapsed.toFixed(2)} s</div>
    </div>`;
  }

  function renderWinScreen(time) {
    return `<div style="text-align:center;margin-top:20vh;color:#ffffff;text-shadow:1px 1px 4px #000;font-family:Arial, sans-serif;">
      <h1>You did it!</h1>
      <p>You reached 10 points and mastered the waves.</p>
      <p>Time: ${time} seconds</p>
      <p>Press <strong>Space</strong> or <strong>Enter</strong> to play again.</p>
    </div>`;
  }

  function renderLoseScreen(score) {
    return `<div style="text-align:center;margin-top:20vh;color:#ffffff;text-shadow:1px 1px 4px #000;font-family:Arial, sans-serif;">
      <h1>Wiped Out!</h1>
      <p>A wave washed over you.</p>
      <p>Your score: ${score}</p>
      <p>Press <strong>Space</strong> or <strong>Enter</strong> to try again.</p>
    </div>`;
  }

  // responsive canvas
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    if (game.state === 'start') {
      uiDiv.innerHTML = renderStartScreen();
    }
  }

  /**
   * Draws two simple arm shapes on the canvas to evoke a first‑person
   * perspective. The arms are drawn as quadrilateral shapes extending
   * upward from the bottom corners toward the center. The colour is a
   * neutral skin tone. Feel free to tweak the proportions for different
   * character styles.
   */
  function drawArms() {
    const armColor = '#f1c27d'; // light skin tone
    const yBase = canvas.height * 0.9;
    const armLength = canvas.height * 0.25;
    const armWidth = canvas.width * 0.08;
    ctx.fillStyle = armColor;
    ctx.strokeStyle = '#d8a77b';
    ctx.lineWidth = 2;
    // left arm
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    ctx.lineTo(canvas.width * 0.2, yBase - armLength);
    ctx.lineTo(canvas.width * 0.2 + armWidth, yBase - armLength);
    ctx.lineTo(armWidth, yBase);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // right arm
    ctx.beginPath();
    ctx.moveTo(canvas.width, yBase);
    ctx.lineTo(canvas.width * 0.8, yBase - armLength);
    ctx.lineTo(canvas.width * 0.8 - armWidth, yBase - armLength);
    ctx.lineTo(canvas.width - armWidth, yBase);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  /**
   * Draws the water and tidal crest. The tide is represented by a single
   * moving shoreline whose depth is controlled by waveFrontZ. The water
   * colour fills the area between the horizon and the tide line, and a
   * wavy crest is drawn at the front to give a sense of motion. The
   * amplitude of the crest increases as the tide gets closer.
   *
   * @param {number} waveFrontZ The world‑space Z coordinate of the tide line
   */
  function drawWater(waveFrontZ) {
    const relZ = waveFrontZ - game.player.z;
    // if the tide is behind the player, no water visible
    if (relZ <= 0) return;
    const horizonY = canvas.height * horizonRatio;
    // compute screen position of the tide line
    const { y: sy } = worldToScreen(0, relZ);
    // fill water area between the horizon and the tide line
    // use a gradient to give depth to the water
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, sy);
    waterGrad.addColorStop(0, '#4fa3d1');
    waterGrad.addColorStop(1, '#1976d2');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, canvas.width, sy - horizonY);
    // draw the wavy crest at the water front
    // wave height increases as the tide approaches the player
    const heightFactor = 1 - relZ / maxDepth;
    const waveHeight = 20 + 40 * heightFactor; // base 20px plus extra
    const amplitude = waveHeight * 0.6;
    const topY = sy - waveHeight;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'; // crest colour
    ctx.beginPath();
    ctx.moveTo(0, topY);
    const peaks = 12;
    for (let i = 0; i <= peaks; i++) {
      const x = (i / peaks) * canvas.width;
      const y = topY + Math.sin((i / peaks) * Math.PI) * amplitude;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(canvas.width, sy);
    ctx.lineTo(0, sy);
    ctx.closePath();
    ctx.fill();
  }
  window.addEventListener('resize', resize);

  const game = new Game();
  // initial UI
  resize();
  uiDiv.innerHTML = renderStartScreen();

})();