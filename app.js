// Pollinations Lens — camera to explanation, billed to the visitor's own balance.
const GEN = "https://gen.pollinations.ai";
const ENTER = "https://enter.pollinations.ai";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const VISION_MODEL = "openai/gpt-5.4-nano";
const TTS_MODEL = "openai/tts-1";
const TOKEN_KEY = "pollinations.lens.token";

const state = {
    token: localStorage.getItem(TOKEN_KEY) || "",
    stream: null,
    frame: null,
    busy: false,
};

const el = (id) => document.getElementById(id);

function status(id, text, tone = "") {
    const node = el(id);
    node.textContent = text;
    node.className = tone ? `status ${tone}` : "status";
}

async function errorText(response) {
    const body = await response.text();
    try {
        const parsed = JSON.parse(body);
        return (
            parsed.error?.message ||
            parsed.error_description ||
            parsed.error ||
            parsed.message ||
            body
        );
    } catch {
        return body.slice(0, 200) || response.statusText;
    }
}

// ---------------------------------------------------------------- sign in

async function signIn() {
    el("signin-button").disabled = true;
    status("signin-status", "Requesting a device code…");
    try {
        const response = await fetch(`${ENTER}/api/device/code`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "generate profile usage" }),
        });
        if (!response.ok) throw new Error(await errorText(response));
        const device = await response.json();

        el("code-box").hidden = false;
        el("user-code").textContent = device.user_code;
        el("verify-link").href =
            device.verification_uri_complete || device.verification_uri;
        status(
            "signin-status",
            "Approve the code in the Pollinations tab. This page waits for you.",
        );

        let interval = (device.interval || 5) * 1000;
        for (;;) {
            await new Promise((resolve) => setTimeout(resolve, interval));
            const tokenResponse = await fetch(`${ENTER}/api/device/token`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    grant_type: DEVICE_GRANT,
                    device_code: device.device_code,
                }),
            });
            if (tokenResponse.ok) {
                const token = await tokenResponse.json();
                state.token = token.access_token;
                localStorage.setItem(TOKEN_KEY, token.access_token);
                status("signin-status", "Signed in.", "ok");
                el("code-box").hidden = true;
                el("signin-button").disabled = false;
                await onSignedIn();
                return;
            }
            const problem = await tokenResponse.json().catch(() => ({}));
            if (problem.error === "authorization_pending") continue;
            if (problem.error === "slow_down") {
                interval += 5000;
                continue;
            }
            throw new Error(problem.error_description || problem.error || "sign-in failed");
        }
    } catch (error) {
        status("signin-status", error.message, "error");
        el("signin-button").disabled = false;
    }
}

async function onSignedIn() {
    el("signin-card").hidden = true;
    el("camera-card").hidden = false;
    el("ask-card").hidden = false;
    await refreshBalance();
}

async function refreshBalance() {
    try {
        const response = await fetch(`${GEN}/account/balance`, {
            headers: { Authorization: `Bearer ${state.token}` },
        });
        if (response.status === 401) {
            localStorage.removeItem(TOKEN_KEY);
            state.token = "";
            el("signin-card").hidden = false;
            el("camera-card").hidden = true;
            el("ask-card").hidden = true;
            status(
                "signin-status",
                "That saved sign-in expired. Sign in again to continue.",
                "error",
            );
            return;
        }
        if (!response.ok) throw new Error(await errorText(response));
        const balance = await response.json();
        const total = Number(
            balance.balance ??
                balance.accountBalance?.total ??
                balance.total ??
                balance.tier ??
                0,
        );
        el("balance-chip").textContent = `balance $${total.toFixed(2)}`;
    } catch {
        el("balance-chip").textContent = "balance —";
    }
}

// ---------------------------------------------------------------- camera

async function startCamera() {
    status("camera-status", "Asking for the camera…");
    try {
        state.stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
        });
        const video = el("video");
        video.hidden = false;
        video.srcObject = state.stream;
        await video.play();
        el("stage").classList.add("on");
        el("canvas").hidden = true;
        el("capture-button").disabled = false;
        el("camera-button").disabled = true;
        status("camera-status", "Camera is live. Frame it, then take a photo.");
    } catch (error) {
        status(
            "camera-status",
            `Camera unavailable (${error.message}). You can upload a photo instead.`,
            "error",
        );
    }
}

function captureFrame() {
    const video = el("video");
    if (!video.videoWidth) {
        status("camera-status", "The camera has no frame yet.", "error");
        return;
    }
    const scale = Math.min(1, 1024 / video.videoWidth);
    const canvas = el("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    state.frame = canvas.toDataURL("image/jpeg", 0.82);
    canvas.hidden = false;
    video.hidden = true;
    el("ask-button").disabled = false;
    status("camera-status", "Photo captured. Ask the model what it sees.");
}

async function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        state.frame = reader.result;
        const canvas = el("canvas");
        const image = new Image();
        image.onload = () => {
            canvas.width = image.width;
            canvas.height = image.height;
            canvas.getContext("2d").drawImage(image, 0, 0);
            canvas.hidden = false;
            el("video").hidden = true;
            el("stage").classList.add("on");
        };
        image.src = reader.result;
        el("ask-button").disabled = false;
        status("camera-status", `Loaded ${file.name}. Ask the model what it sees.`);
    };
    reader.readAsDataURL(file);
}

// ---------------------------------------------------------------- asking

async function ask(question) {
    if (!state.frame || state.busy) return;
    state.busy = true;
    el("ask-button").disabled = true;
    status("ask-status", "The model is looking…");
    try {
        const response = await fetch(`${GEN}/v1/chat/completions`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${state.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                model: VISION_MODEL,
                messages: [
                    {
                        role: "user",
                        content: [
                            {
                                type: "text",
                                text: `${question}\n\nAnswer in plain language, in three short labelled parts: "What you see", "Why it matters", "What to check next". Only describe what is visible in the photo.`,
                            },
                            { type: "image_url", image_url: { url: state.frame } },
                        ],
                    },
                ],
                max_tokens: 800,
                temperature: 0.3,
            }),
        });
        if (!response.ok) throw new Error(await errorText(response));
        const data = await response.json();
        const answer = data.choices?.[0]?.message?.content?.trim();
        el("answer").hidden = false;
        el("answer").textContent = answer || "The model returned nothing.";
        el("read-button").hidden = false;
        status("ask-status", "", "ok");
        await refreshBalance();
    } catch (error) {
        status("ask-status", error.message, "error");
    } finally {
        state.busy = false;
        el("ask-button").disabled = false;
    }
}

async function readAloud() {
    const text = el("answer").textContent;
    if (!text) return;
    status("ask-status", "Recording the answer…");
    try {
        const response = await fetch(`${GEN}/v1/audio/speech`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${state.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                model: TTS_MODEL,
                input: text.slice(0, 1200),
                voice: "alloy",
            }),
        });
        if (!response.ok) throw new Error(await errorText(response));
        const blob = await response.blob();
        const audio = el("audio");
        audio.src = URL.createObjectURL(blob);
        audio.hidden = false;
        await audio.play();
        status("ask-status", "", "ok");
    } catch (error) {
        status("ask-status", error.message, "error");
    }
}

// ---------------------------------------------------------------- wiring

el("signin-button").addEventListener("click", signIn);
el("camera-button").addEventListener("click", startCamera);
el("capture-button").addEventListener("click", captureFrame);
el("file-input").addEventListener("change", (event) => loadFile(event.target.files[0]));
el("ask-button").addEventListener("click", () => ask(el("question").value));
el("read-button").addEventListener("click", readAloud);

if (state.token) {
    status("signin-status", "Signed in.", "ok");
    onSignedIn();
}
