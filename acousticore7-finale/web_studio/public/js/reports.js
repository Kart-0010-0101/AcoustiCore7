(() => {
  'use strict';

  const ORDER = ['theory', 'prototype', 'perfboard', 'mvp'];
  const SLOT_META = {
    theory: { step: 'STEP 01', title: 'THEORY & PINOUT SCHEMATIC' },
    prototype: { step: 'STEP 02', title: 'BREADBOARD PROTOTYPE' },
    perfboard: { step: 'STEP 03', title: 'SOLDERED PERFBOARD PCB' },
    mvp: { step: 'STEP 04', title: 'FINAL ENCLOSED MVP' },
  };

  const media = { theory: null, prototype: null, perfboard: null, mvp: null, mvpStudio: null };
  let mvpView = 'bench';
  let activeLbIdx = -1;

  const lightbox = document.getElementById('lightbox');
  const lbStep = document.getElementById('lbStep');
  const lbTitle = document.getElementById('lbTitle');
  const lbBody = document.getElementById('lbBody');

  // Mount frameless transparent waving dwarf mascot in topbar
  const mascotCanvas = document.getElementById('reportsMascot');
  if (mascotCanvas) {
    (async () => {
      try {
        const mod = await import('/js/pixel_mascot.js');
        if (typeof mod.createPixelMascot === 'function') {
          mod.createPixelMascot(mascotCanvas, { scale: 2, mode: 'healthy' });
        }
      } catch (_) {}
    })();
  }

  function isVideo(url) {
    return /\.(mp4|webm)$/i.test(url || '');
  }

  function getSlotUrl(slot) {
    if (slot === 'mvp') {
      return mvpView === 'studio' && media.mvpStudio ? media.mvpStudio : media.mvp;
    }
    return media[slot];
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lbBody.innerHTML = '';
    activeLbIdx = -1;
  }

  function renderLightbox(idx) {
    const slot = ORDER[((idx % ORDER.length) + ORDER.length) % ORDER.length];
    activeLbIdx = ORDER.indexOf(slot);
    const url = getSlotUrl(slot);
    if (!url) return;

    const meta = SLOT_META[slot];
    lbStep.textContent = meta.step;
    lbTitle.textContent = slot === 'mvp'
      ? `${meta.title} · ${mvpView.toUpperCase()}`
      : meta.title;
    lbBody.innerHTML = '';

    if (isVideo(url)) {
      const vid = document.createElement('video');
      vid.src = url;
      vid.controls = true;
      vid.autoplay = true;
      vid.loop = true;
      lbBody.appendChild(vid);
    } else {
      const img = document.createElement('img');
      img.src = url;
      img.alt = meta.title;
      if (/\.svg$/i.test(url)) img.className = 'is-svg';
      lbBody.appendChild(img);
    }
    lightbox.hidden = false;
  }

  function openLightbox(slot) {
    const idx = ORDER.indexOf(slot);
    if (idx >= 0) renderLightbox(idx);
  }

  document.getElementById('lbClose').addEventListener('click', closeLightbox);
  document.getElementById('lbPrev').addEventListener('click', () => renderLightbox(activeLbIdx - 1));
  document.getElementById('lbNext').addEventListener('click', () => renderLightbox(activeLbIdx + 1));
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  window.addEventListener('keydown', (e) => {
    if (!lightbox.hidden) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') renderLightbox(activeLbIdx - 1);
      else if (e.key === 'ArrowRight') renderLightbox(activeLbIdx + 1);
      return;
    }
    if (e.key === '1') openLightbox('theory');
    else if (e.key === '2') openLightbox('prototype');
    else if (e.key === '3') openLightbox('perfboard');
    else if (e.key === '4') openLightbox('mvp');
  });

  function mountSlot(slot, url) {
    const well = document.getElementById(`well-${slot}`);
    const ph = document.getElementById(`ph-${slot}`);
    const frame = document.getElementById(`frame-${slot}`);
    if (!well) return;

    if (!url) {
      if (ph) ph.hidden = false;
      if (frame) frame.hidden = true;
      return;
    }

    if (ph) ph.hidden = true;

    if (slot === 'theory' && frame) {
      frame.hidden = false;
      frame.innerHTML = '';
      const img = document.createElement('img');
      img.src = url;
      img.alt = SLOT_META[slot].title;
      frame.appendChild(img);
    } else {
      well.querySelectorAll('img, video').forEach((n) => n.remove());
      if (isVideo(url)) {
        const vid = document.createElement('video');
        vid.src = url;
        vid.muted = true;
        vid.loop = true;
        vid.autoplay = true;
        vid.playsInline = true;
        well.appendChild(vid);
      } else {
        const img = document.createElement('img');
        img.src = url;
        img.alt = SLOT_META[slot].title;
        well.appendChild(img);
      }
    }

    const trigger = () => openLightbox(slot);
    well.onclick = trigger;
    well.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        trigger();
      }
    };
  }

  document.querySelectorAll('[data-inspect]').forEach((btn) => {
    btn.addEventListener('click', () => openLightbox(btn.dataset.inspect));
  });

  document.querySelectorAll('[data-mvp-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mvpView = btn.dataset.mvpView;
      document.querySelectorAll('[data-mvp-view]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      mountSlot('mvp', getSlotUrl('mvp'));
      if (!lightbox.hidden && ORDER[activeLbIdx] === 'mvp') {
        renderLightbox(activeLbIdx);
      }
    });
  });

  fetch('/api/reports-media', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((data) => {
      media.theory = data.theory || null;
      media.prototype = data.prototype || null;
      media.perfboard = data.perfboard || null;
      media.mvp = data.mvp || null;
      media.mvpStudio = data.mvpStudio || null;

      mountSlot('theory', media.theory);
      mountSlot('prototype', media.prototype);
      mountSlot('perfboard', media.perfboard);
      mountSlot('mvp', getSlotUrl('mvp'));
    })
    .catch(() => {});
})();
