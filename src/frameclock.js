// Gives every video frame its own slot on a steady grid of 1/fps.
//
// The capture card's timestamps wobble by a few milliseconds, and mp4-muxer rounds them to 1/fps:
// two frames could land in the same slot (0 ms long) and leave the next one empty (33 ms long).
// Here each frame takes the next free slot, and the grid is compared with the real time
// of every frame, so the video never drifts away from the audio:
// - if frames are missing, their slots are skipped;
// - if the card delivers more frames than fit, the extra one is dropped.
(() => {
  const MAX_AHEAD = 2; // slots the video may run ahead of the real time

  class FrameClock {
    constructor(fps) {
      this.fps = fps;
      this.base = null;
      this.last = -1;
    }

    // Real timestamp (us) -> timestamp on the grid (us), or null if the frame doesn't fit.
    next(ts) {
      if (this.base === null) this.base = ts;
      const real = ((ts - this.base) * this.fps) / 1e6;
      let slot = this.last + 1;
      if (slot - real > MAX_AHEAD) return null;
      if (real - slot >= 1) slot = Math.round(real);
      this.last = slot;
      return this.base + Math.round((slot * 1e6) / this.fps);
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { FrameClock };
  else window.FrameClock = FrameClock;
})();
