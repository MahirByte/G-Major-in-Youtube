const enabled = document.getElementById("enabled");
const wetMix = document.getElementById("wetMix");
const masterGain = document.getElementById("masterGain");
const layers = document.getElementById("layers");
const reattach = document.getElementById("reattach");
const status = document.getElementById("status");

let state = null;

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function sendToContent(type, payload = {}) {
  const tabId = await getActiveTabId();
  if (!tabId) return null;

  return chrome.tabs.sendMessage(tabId, { type, payload });
}

function layerControl(name, value, index) {
  const wrapper = document.createElement("div");
  wrapper.className = "layer";

  const label = document.createElement("label");
  label.textContent = name;

  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = "1.5";
  input.step = "0.01";
  input.value = String(value);

  input.addEventListener("input", async () => {
    state.settings.layerGains[index] = Number(input.value);
    await sendToContent("GMajorUpdate", { layerGains: state.settings.layerGains });
  });

  wrapper.append(label, input);
  return wrapper;
}

function renderLayerControls() {
  layers.innerHTML = "";
  state.layerConfigs.forEach((layer, index) => {
    layers.append(layerControl(layer.name, state.settings.layerGains[index], index));
  });
}

async function init() {
  const response = await sendToContent("GMajorGetState");
  if (!response?.ok) {
    status.textContent = "Open a YouTube video tab first.";
    return;
  }

  state = response;

  enabled.checked = state.settings.enabled;
  wetMix.value = String(state.settings.wetMix);
  masterGain.value = String(state.settings.masterGain);

  renderLayerControls();

  enabled.addEventListener("change", async () => {
    state.settings.enabled = enabled.checked;
    await sendToContent("GMajorUpdate", { enabled: enabled.checked });
  });

  wetMix.addEventListener("input", async () => {
    state.settings.wetMix = Number(wetMix.value);
    await sendToContent("GMajorUpdate", { wetMix: state.settings.wetMix });
  });

  masterGain.addEventListener("input", async () => {
    state.settings.masterGain = Number(masterGain.value);
    await sendToContent("GMajorUpdate", { masterGain: state.settings.masterGain });
  });
}

reattach.addEventListener("click", async () => {
  await sendToContent("GMajorReattach");
  status.textContent = "Audio graph reattached.";
  setTimeout(() => {
    status.textContent = "";
  }, 1500);
});

init();
