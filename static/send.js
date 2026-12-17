const subscriptionStatus = document.getElementById("subscriptionStatus");
const subscriptionNote = document.getElementById("subscriptionNote");
const expiryDate = document.getElementById("expiryDate");
const daysLeft = document.getElementById("daysLeft");
const planName = document.getElementById("planName");
const settingsForm = document.getElementById("settingsForm");
const configMessage = document.getElementById("configMessage");
const sendSingleButton = document.getElementById("sendSingleButton");
const sendBatchButton = document.getElementById("sendBatchButton");
const sendContinuousButton = document.getElementById("sendContinuousButton");
const stopButton = document.getElementById("stopButton");
const controlMessage = document.getElementById("controlMessage");
const batchCount = document.getElementById("batchCount");
const credentialUpdateCard = document.getElementById("credentialUpdateCard");
const credentialUpdateForm = document.getElementById("credentialUpdateForm");
const credentialAppPassword = document.getElementById("credentialAppPassword");
const credentialUpdateMessage = document.getElementById("credentialUpdateMessage");
const emailsSentToday = document.getElementById("emailsSentToday");
const emailsSentTotal = document.getElementById("emailsSentTotal");
const failedEmails = document.getElementById("failedEmails");
const dailyLimit = document.getElementById("dailyLimit");

let subscriptionAllowsSending = false;
let credentialsUpdateRequired = false;
let sendStatusPollTimer = null;
let sendStatusSawActive = false;
let sendStatusInactivePolls = 0;

function setButtonLoading(button, loadingText) {
    if (!button) return () => {};
    const originalText = button.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = loadingText;
    return () => {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.textContent = originalText;
    };
}

// Notification elements
const notificationBell = document.getElementById("notificationBell");
const notificationBadge = document.getElementById("notificationBadge");
const notificationDropdown = document.getElementById("notificationDropdown");
const notificationList = document.getElementById("notificationList");
const dismissAllNotifications = document.getElementById("dismissAllNotifications");

async function readJsonResponse(response, fallbackMessage = "Request failed.") {
    const contentType = response.headers.get("content-type") || "";
    const rawText = await response.text();

    if (!rawText) {
        return { success: false, message: fallbackMessage };
    }

    try {
        const result = contentType.includes("application/json") ? JSON.parse(rawText) : null;
        if (result) {
            return {
                ...result,
                success: response.ok ? result.success !== false : false,
                message: result.message || result.detail || fallbackMessage,
            };
        }
    } catch (error) {
        // Fall through to plain-text handling below.
    }

    const textMessage = rawText.trim();
    return {
        success: false,
        message: textMessage || fallbackMessage,
    };
}

async function apiGet(path) {
    const response = await fetch(path, { credentials: "same-origin" });
    return readJsonResponse(response, "Request failed.");
}

async function apiPost(path, body = {}) {
    const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "same-origin",
    });
    return readJsonResponse(response, "Request failed.");
}

function setActionState(enabled) {
    if (sendSingleButton) sendSingleButton.disabled = !enabled;
    if (sendBatchButton) sendBatchButton.disabled = !enabled;
    if (sendContinuousButton) sendContinuousButton.disabled = !enabled;
    if (stopButton) stopButton.disabled = !enabled;
}

function syncSendActionState() {
    setActionState(subscriptionAllowsSending && !credentialsUpdateRequired);
}

function showMessage(container, text, success = true) {
    container.textContent = text;
    container.className = `message ${success ? "success" : "error"}`;
}

function formatExpiryDate(value) {
    if (!value) {
        return "Not set";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "Not set";
    }

    const day = String(date.getDate()).padStart(2, "0");
    const month = date.toLocaleString("en-US", { month: "short" });
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${day} ${month} ${year} ${hours}:${minutes}`;
}

function updateSubscriptionUI(data) {
    if (!data) return;
    const isRequired = data.subscription_required !== false;
    if (data.active) {
        subscriptionStatus.textContent = "Active";
        subscriptionStatus.className = "status active";
        subscriptionNote.textContent = "Subscription is active. You may send emails.";
        if (data.plan) {
            planName.textContent = `${data.plan.name} (KES ${data.plan.price})`;
        } else {
            planName.textContent = "—";
        }
    } else if (isRequired) {
        subscriptionStatus.textContent = "Inactive";
        subscriptionStatus.className = "status inactive";
        subscriptionNote.textContent = "Subscription is required to use sending features. Go to subscription page.";
        planName.textContent = "—";
    } else {
        subscriptionStatus.textContent = "Not required";
        subscriptionStatus.className = "status active";
        subscriptionNote.textContent = "Subscription gating is disabled for development.";
        planName.textContent = "—";
    }
    expiryDate.textContent = formatExpiryDate(data.expiry);
    daysLeft.textContent = data.days_left ?? 0;
    subscriptionAllowsSending = data.active || !isRequired;
    syncSendActionState();
}

function updateSettingsUI(data) {
    document.getElementById("gmailEmail").value = data.gmail_email || "";
    document.getElementById("emailSubject").value = data.email_subject || "";
    document.getElementById("emailBody").value = data.email_body || "";
    document.getElementById("startHour").value = data.start_hour ?? 0;
    document.getElementById("endHour").value = data.end_hour ?? 23;
    document.getElementById("timeVariation").value = data.time_variation_seconds || 300;
}

function updateStatsUI(data) {
    emailsSentToday.textContent = data.emails_sent_today || 0;
    emailsSentTotal.textContent = data.emails_sent_total || 0;
    failedEmails.textContent = data.failed_emails || 0;
    dailyLimit.textContent = data.daily_limit || 0;
    if (data.credentials_prompt_required) {
        showCredentialUpdatePrompt();
    }
    if (data.is_sending) {
        startSendStatusPolling();
    }
}

function showCredentialUpdatePrompt() {
    credentialsUpdateRequired = true;
    credentialUpdateCard.style.display = "block";
    syncSendActionState();
}

function stopSendStatusPolling() {
    if (sendStatusPollTimer !== null) {
        window.clearInterval(sendStatusPollTimer);
        sendStatusPollTimer = null;
    }
}

function startSendStatusPolling() {
    if (sendStatusPollTimer !== null) return;
    sendStatusSawActive = false;
    sendStatusInactivePolls = 0;
    sendStatusPollTimer = window.setInterval(async () => {
        try {
            const stats = await apiGet("/api/stats");
            if (stats.success === false) {
                throw new Error(stats.message || "Could not check the send status.");
            }
            updateStatsUI(stats);
            if (stats.is_sending) {
                sendStatusSawActive = true;
                sendStatusInactivePolls = 0;
            } else {
                sendStatusInactivePolls += 1;
                if (
                    stats.credentials_prompt_required ||
                    sendStatusSawActive ||
                    sendStatusInactivePolls >= 3
                ) {
                    stopSendStatusPolling();
                }
            }
        } catch (error) {
            console.error("Could not check the send status:", error);
            stopSendStatusPolling();
            showMessage(controlMessage, error.message || "Could not check the send status.", false);
        }
    }, 2500);
}

function buildConfigPayload(appPassword = "") {
    return {
        gmail_email: document.getElementById("gmailEmail").value,
        app_password: appPassword,
        email_subject: document.getElementById("emailSubject").value,
        email_body: document.getElementById("emailBody").value,
        start_hour: parseInt(document.getElementById("startHour").value, 10),
        end_hour: parseInt(document.getElementById("endHour").value, 10),
        time_variation_seconds: parseFloat(document.getElementById("timeVariation").value),
    };
}

async function loadPageState() {
    try {
        const subscription = await apiGet("/api/subscription");
        updateSubscriptionUI(subscription);

        const config = await apiGet("/api/config");
        updateSettingsUI(config);

        const stats = await apiGet("/api/stats");
        updateStatsUI(stats);

        // Load notifications
        loadNotifications();
    } catch (error) {
        showMessage(controlMessage, error.message || "Could not refresh the send page.", false);
    }
}

settingsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const finishLoading = setButtonLoading(event.submitter, "Saving...");
    const payload = buildConfigPayload();
    try {
        const result = await apiPost("/api/config", payload);
        finishLoading();
        showMessage(configMessage, result.message || "Settings saved.", result.success !== false);
        if (result.success) {
            await loadPageState();
        }
    } catch (error) {
        finishLoading();
        showMessage(configMessage, error.message || "Could not save settings.", false);
    }
});

credentialUpdateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const finishLoading = setButtonLoading(event.submitter, "Verifying...");
    const appPassword = credentialAppPassword.value;
    try {
        const result = await apiPost("/api/config", buildConfigPayload(appPassword));
        finishLoading();
        showMessage(
            credentialUpdateMessage,
            result.message || "Could not verify the Gmail app password.",
            result.success !== false,
        );
        if (result.success) {
            credentialsUpdateRequired = false;
            credentialUpdateCard.style.display = "none";
            credentialAppPassword.value = "";
            syncSendActionState();
            await loadPageState();
            showMessage(controlMessage, "Gmail credentials verified and saved. You can try sending again.");
        }
    } catch (error) {
        finishLoading();
        showMessage(credentialUpdateMessage, error.message || "Could not save Gmail credentials.", false);
    }
});

sendSingleButton.addEventListener("click", async () => {
    const finishLoading = setButtonLoading(sendSingleButton, "Sending...");
    try {
        const result = await apiPost("/api/send/single");
        finishLoading();
        showMessage(controlMessage, result.message || "Sent single email.", result.success !== false);
        await loadPageState();
    } catch (error) {
        finishLoading();
        showMessage(controlMessage, error.message || "The send request failed.", false);
    }
});

sendBatchButton.addEventListener("click", async () => {
    const count = parseInt(batchCount.value, 10);
    if (!count || count <= 0) {
        showMessage(controlMessage, "Batch count must be a number greater than 0.", false);
        return;
    }
    const finishLoading = setButtonLoading(sendBatchButton, "Starting...");
    try {
        const result = await apiPost("/api/send/batch", { count });
        finishLoading();
        showMessage(controlMessage, result.message || "Batch started.", result.success !== false);
        if (result.success !== false) startSendStatusPolling();
        await loadPageState();
    } catch (error) {
        finishLoading();
        showMessage(controlMessage, error.message || "The batch send request failed.", false);
    }
});

stopButton.addEventListener("click", async () => {
    const finishLoading = setButtonLoading(stopButton, "Stopping...");
    try {
        const result = await apiPost("/api/send/stop");
        finishLoading();
        showMessage(controlMessage, result.message || "Stopped.", result.success !== false);
        await loadPageState();
    } catch (error) {
        finishLoading();
        showMessage(controlMessage, error.message || "The stop request failed.", false);
    }
});

// Notification functions
async function loadNotifications() {
    const result = await apiGet("/api/notifications");
    if (result.success !== false) {
        updateNotificationUI(result);
    }
}

function updateNotificationUI(data) {
    const notifications = data.notifications || [];
    const summary = data.summary || { total_unread: 0 };
    
    // Update badge
    if (summary.total_unread > 0) {
        notificationBadge.textContent = summary.total_unread;
        notificationBadge.classList.remove("hidden");
    } else {
        notificationBadge.classList.add("hidden");
    }
    
    // Update notification list
    if (notifications.length === 0) {
        notificationList.innerHTML = '<p class="no-notifications">No notifications</p>';
    } else {
        notificationList.innerHTML = notifications.map((notification, index) => {
            const priorityClass = `priority-${notification.priority}`;
            const unreadClass = notification.read ? "" : "unread";
            const time = new Date(notification.created_at).toLocaleString();
            
            return `
                <div class="notification-item ${priorityClass} ${unreadClass}" data-index="${index}">
                    <div class="notification-item-title">${notification.title}</div>
                    <div class="notification-item-message">${notification.message}</div>
                    <div class="notification-item-time">${time}</div>
                </div>
            `;
        }).join("");
    }
}

function toggleNotificationDropdown() {
    notificationDropdown.classList.toggle("hidden");
}

function closeNotificationDropdown() {
    notificationDropdown.classList.add("hidden");
}

// Notification event listeners
if (notificationBell) {
    notificationBell.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleNotificationDropdown();
        notificationBell.setAttribute("aria-busy", "true");
        Promise.resolve(loadNotifications()).finally(() => {
            notificationBell.removeAttribute("aria-busy");
        });
    });
}

if (dismissAllNotifications) {
    dismissAllNotifications.addEventListener("click", async () => {
        const finishLoading = setButtonLoading(dismissAllNotifications, "Dismissing...");
        const result = await apiPost("/api/notifications/dismiss-all");
        finishLoading();
        await loadNotifications();
        showMessage(controlMessage, result.message || "Notifications dismissed.", result.success !== false);
    });
}

// Close dropdown when clicking outside
document.addEventListener("click", (e) => {
    if (!notificationDropdown.contains(e.target) && !notificationBell.contains(e.target)) {
        closeNotificationDropdown();
    }
});

// Auto-refresh notifications every 30 seconds
setInterval(loadNotifications, 30000);

// Formatting toolbar functionality
const formatButtons = document.querySelectorAll('.format-btn');
const emailBody = document.getElementById('emailBody');

formatButtons.forEach(button => {
    button.addEventListener('click', () => {
        const format = button.dataset.format;
        applyFormatting(format);
    });
});

function applyFormatting(format) {
    const textarea = emailBody;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = textarea.value.substring(start, end);
    
    let formatting;
    switch(format) {
        case 'bold':
            formatting = { prefix: '**', suffix: '**' };
            break;
        case 'italic':
            formatting = { prefix: '*', suffix: '*' };
            break;
        case 'underline':
            formatting = { prefix: '__', suffix: '__' };
            break;
        default:
            return;
    }
    
    const newText = textarea.value.substring(0, start) + 
                   formatting.prefix + selectedText + formatting.suffix + 
                   textarea.value.substring(end);
    
    textarea.value = newText;
    
    // Set cursor position after the formatting
    const newPosition = selectedText ? end + formatting.prefix.length + formatting.suffix.length : start + formatting.prefix.length;
    textarea.setSelectionRange(newPosition, newPosition);
    textarea.focus();
}

// Keyboard shortcuts for formatting
emailBody.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
        switch(e.key.toLowerCase()) {
            case 'b':
                e.preventDefault();
                applyFormatting('bold');
                break;
            case 'i':
                e.preventDefault();
                applyFormatting('italic');
                break;
            case 'u':
                e.preventDefault();
                applyFormatting('underline');
                break;
        }
    }
});

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadPageState);
} else {
    loadPageState();
}

const logoutButton = document.getElementById("logoutButton");
if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        const finishLoading = setButtonLoading(logoutButton, "Logging out...");
        try {
            const result = await apiPost("/api/logout", {});
            finishLoading();
            if (result.success) {
                window.location.href = result.redirect || "/login";
            } else {
                showMessage(controlMessage, result.message || "Logout failed.", false);
            }
        } catch (error) {
            finishLoading();
            showMessage(controlMessage, error.message || "Logout failed.", false);
        }
    });
}
