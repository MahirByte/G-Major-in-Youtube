(() => {
  const STORAGE_KEY = "gMajorSettings";
  let audioCtx;
  let sourceNode;
  let dryGain;
  let wetMaster;
  let layers = [];
  let targetVideo;

  const defaultSettings = {
    enabled: true,
    wetMix: 0.8,
    masterGain: 1.0,
    layerGains: [0.5, 0.5, 0.45, 0.45, 0.5, 0.5]
  };

  let settings = { ...defaultSettings };

  const layerConfigs = [
    { name: "1: pitch -5 + Monster", semitone: -5, voice: "monster" },
    { name: "2: pitch -5", semitone: -5, voice: "none" },
    { name: "3: pitch +4", semitone: 4, voice: "none" },
    { name: "4: pitch +4", semitone: 4, voice: "none" },
    { name: "5: Chipmunk", semitone: 0, voice: "chipmunk" },
    { name: "6: pitch +5 + Chipmunk", semitone: 5, voice: "chipmunk" }
  ];

  function semitoneToPlaybackRate(semitones) {
    return Math.pow(2, semitones / 12);
  }

  function makePitchShifterNode(ctx, semitones) {
    const delay = ctx.createDelay(0.1);
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    delay.delayTime.value = 0.03;
    lfo.frequency.value = Math.max(0.05, Math.abs(semitones) * 0.2);
    lfoGain.gain.value = semitones > 0 ? -0.015 : 0.015;
    lfo.connect(lfoGain).connect(delay.delayTime);
    lfo.start();

    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;

    delay.connect(feedback).connect(delay);

    const out = ctx.createGain();
    out.gain.value = 1;
    delay.connect(out);

    return {
      input: delay,
      output: out,
      stop: () => lfo.stop()
    };
  }

  function makeVoiceColor(ctx, voiceType) {
    const input = ctx.createGain();
    const output = ctx.createGain();

    if (voiceType === "monster") {
      const low = ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 200;
      low.gain.value = 10;

      const band = ctx.createBiquadFilter();
      band.type = "peaking";
      band.frequency.value = 500;
      band.Q.value = 1;
      band.gain.value = 6;

      const distort = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 255 - 1;
        curve[i] = Math.tanh(2.5 * x);
      }
      distort.curve = curve;
      distort.oversample = "4x";

      input.connect(low).connect(band).connect(distort).connect(output);
    } else if (voiceType === "chipmunk") {
      const high = ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 2000;
      high.gain.value = 8;

      const notch = ctx.createBiquadFilter();
      notch.type = "notch";
      notch.frequency.value = 350;
      notch.Q.value = 2;

      input.connect(notch).connect(high).connect(output);
    } else {
      input.connect(output);
    }

    return { input, output };
  }

  function createLayerGraph(ctx, config, gainValue) {
    const input = ctx.createGain();
    const pitchRate = semitoneToPlaybackRate(config.semitone);
    const pitchGain = ctx.createGain();
    pitchGain.gain.value = Math.min(1.25, Math.max(0.3, pitchRate));

    const shifter = makePitchShifterNode(ctx, config.semitone);
    const color = makeVoiceColor(ctx, config.voice);
    const layerGain = ctx.createGain();
    layerGain.gain.value = gainValue;

    input.connect(shifter.input);
    shifter.output.connect(pitchGain).connect(color.input).connect(layerGain);

    return {
      input,
      output: layerGain,
      shifter,
      gain: layerGain,
      config
    };
  }

  async function loadSettings() {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    settings = {
      ...defaultSettings,
      ...(data[STORAGE_KEY] || {})
    };
  }

  async function saveSettings() {
    await chrome.storage.local.set({
      [STORAGE_KEY]: settings
    });
  }

  function destroyAudioGraph() {
    layers.forEach((layer) => {
      try {
        layer.shifter.stop();
      } catch (err) {
        // no-op
      }
    });

    layers = [];

    if (sourceNode) {
      sourceNode.disconnect();
      sourceNode = null;
    }

    if (dryGain) {
      dryGain.disconnect();
      dryGain = null;
    }

    if (wetMaster) {
      wetMaster.disconnect();
      wetMaster = null;
    }

    if (audioCtx) {
      audioCtx.close();
      audioCtx = null;
    }
  }

  function attachAudioGraph(video) {
    if (!video) return;

    destroyAudioGraph();

    audioCtx = new AudioContext();
    sourceNode = audioCtx.createMediaElementSource(video);

    dryGain = audioCtx.createGain();
    dryGain.gain.value = settings.enabled ? 1 - settings.wetMix : 1;

    wetMaster = audioCtx.createGain();
    wetMaster.gain.value = settings.enabled ? settings.wetMix * settings.masterGain : 0;

    sourceNode.connect(dryGain).connect(audioCtx.destination);

    layers = layerConfigs.map((config, index) => {
      const layer = createLayerGraph(
        audioCtx,
        config,
        settings.layerGains[index] ?? defaultSettings.layerGains[index]
      );
      sourceNode.connect(layer.input);
      layer.output.connect(wetMaster);
      return layer;
    });

    wetMaster.connect(audioCtx.destination);
  }

  function updateMix() {
    if (!audioCtx || !dryGain || !wetMaster) return;
    dryGain.gain.value = settings.enabled ? 1 - settings.wetMix : 1;
    wetMaster.gain.value = settings.enabled ? settings.wetMix * settings.masterGain : 0;

    layers.forEach((layer, index) => {
      layer.gain.gain.value = settings.layerGains[index] ?? defaultSettings.layerGains[index];
    });
  }

  function findYoutubeVideo() {
    return document.querySelector("video.html5-main-video") || document.querySelector("video");
  }

  async function ensureAttached() {
    await loadSettings();
    const video = findYoutubeVideo();
    if (!video) return;

    if (video !== targetVideo) {
      targetVideo = video;
      attachAudioGraph(targetVideo);
    } else {
      updateMix();
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "GMajorGetState") {
      sendResponse({ ok: true, settings, layerConfigs });
      return true;
    }

    if (msg?.type === "GMajorUpdate") {
      settings = {
        ...settings,
        ...msg.payload,
        layerGains: msg.payload?.layerGains || settings.layerGains
      };
      saveSettings().then(() => {
        updateMix();
        sendResponse({ ok: true, settings });
      });
      return true;
    }

    if (msg?.type === "GMajorReattach") {
      ensureAttached().then(() => sendResponse({ ok: true }));
      return true;
    }

    return false;
  });

  let lastUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      setTimeout(() => {
        ensureAttached();
      }, 1000);
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && audioCtx?.state === "suspended") {
      audioCtx.resume();
    }
  });

  setInterval(() => {
    ensureAttached();
  }, 3000);

  ensureAttached();
})();
