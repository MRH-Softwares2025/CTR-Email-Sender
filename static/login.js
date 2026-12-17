const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const passwordToggleButton = document.getElementById("passwordToggleButton");

async function apiPostForm(path, formData) {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);
        const response = await fetch(path, {
            method: "POST",
            body: formData,
            signal: controller.signal,
        });
        clearTimeout(timeoutId);

        let result = {};
        try {
            result = await response.json();
        } catch {
            result = {};
        }

        if (!response.ok) {
            return {
                success: false,
                message: result.detail || result.message || `Request failed (${response.status}).`,
            };
        }

        return {
            success: Boolean(result.success ?? true),
            message: result.message || "Request completed.",
            ...result,
        };
    } catch (error) {
        const timedOut = error && error.name === "AbortError";
        return {
            success: false,
            message: timedOut
                ? "Request timed out. Please try again."
                : "Could not reach the server. Check that the app is running, then try again.",
        };
    }
}

if (passwordToggleButton) {
    passwordToggleButton.addEventListener("click", () => {
        const passwordField = document.getElementById("loginPassword");
        if (!passwordField) return;
        const isPassword = passwordField.type === "password";
        passwordField.type = isPassword ? "text" : "password";
        passwordToggleButton.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
    });
}

function showMessage(text, success = true) {
    loginMessage.textContent = text;
    loginMessage.className = `message ${success ? "success" : "error"}`;
}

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

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = loginForm.querySelector('button[type="submit"]');
    const finishLoading = setButtonLoading(submitButton, "Logging in...");
    
    const formData = new FormData();
    formData.append("gmail_email", document.getElementById("gmailEmail").value);
    formData.append("password", document.getElementById("loginPassword").value);
    
    try {
        const result = await apiPostForm("/api/login", formData);
        finishLoading();
        if (result.success) {
            showMessage(result.message || "Login successful.");
            // Redirect based on subscription status
            const redirectUrl = result.redirect || "/subscription";
            setTimeout(() => {
                window.location.href = redirectUrl;
            }, 1000);
        } else {
            showMessage(result.message || "Login failed.", false);
        }
    } catch (error) {
        finishLoading();
        showMessage(error.message || "Login failed.", false);
    }
});
