(() => {
  'use strict';

  const SLOT_TITLES = {
    theory: 'THEORY & PINOUT DIAGRAM',
    prototype: 'BREADBOARD PROTOTYPE',
    mvp: 'FINAL ENCLOSED MVP',
  };

  const mediaUrls = { theory: null, prototype: null, mvp: null };
  const lightbox = document.getElementById('lightbox');
  const lbTitle = document.getElementById('lbTitle');
  const lbBody = document.getElementById('lbBody');
  const lbClose = document.getElementById('lbClose');

  function isVideo(url) {
    return /\.(mp4|webm)$/i.test(url || '');
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lbBody.innerHTML = '';
  }

  function openLightbox(slot) {
    const url = mediaUrls[slot];
    if (!url) return;
    lbTitle.textContent = SLOT_TITLES[slot] || 'PREVIEW';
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
      img.alt = SLOT_TITLES[slot] || slot;
      lbBody.appendChild(img);
    }
    lightbox.hidden = false;
  }

  lbClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !lightbox.hidden) closeLightbox();
  });

  function mountSlot(slot, url) {
    mediaUrls[slot] = url || null;
    const well = document.getElementById(`well-${slot}`);
    const badge = document.getElementById(`badge-${slot}`);
    const ph = document.getElementById(`ph-${slot}`);
    if (!well || !badge) return;

    if (!url) {
      well.classList.remove('has-media');
      badge.textContent = 'SLOT EMPTY';
      badge.classList.remove('loaded');
      if (ph) ph.hidden = false;
      return;
    }

    if (ph) ph.hidden = true;
    well.classList.add('has-media');
    badge.textContent = isVideo(url) ? 'VIDEO READY' : 'LOADED';
    badge.classList.add('loaded');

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
      img.alt = SLOT_TITLES[slot] || slot;
      well.appendChild(img);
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

  fetch('/api/reports-media', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((data) => {
      mountSlot('theory', data.theory);
      mountSlot('prototype', data.prototype);
      mountSlot('mvp', data.mvp);
    })
    .catch(() => {
      // Leave sleek game-HUD placeholders visible when API unavailable.
    });
})();
