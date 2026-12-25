const $ = (selector) => document.querySelector(selector);

const authScreen = $("#authScreen");
const appScreen = $("#appScreen");
const loginForm = $("#loginForm");
const registerForm = $("#registerForm");
const authMessage = $("#authMessage");
const appMessage = $("#appMessage");

const money = (value) =>
    Number(value).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });

async function api(url, options = {}) {
    const response = await fetch(`/api${url}`, {
        ...options,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || "Ocorreu um erro.");
    }

    return data;
}

function showAuth() {
    authScreen.classList.remove("hidden");
    appScreen.classList.add("hidden");
}

function showApp(user) {
    authScreen.classList.add("hidden");
    appScreen.classList.remove("hidden");

    $("#welcomeName").textContent = `Olá, ${user.name}!`;

    loadDashboard();
    loadTransactions();
}

function showMessage(element, message, success = false) {
    element.textContent = message;
    element.style.color = success ? "#159b68" : "#dc5262";
}

$("#toggleAuth").addEventListener("click", () => {
    const registering = registerForm.classList.contains("hidden");

    registerForm.classList.toggle("hidden");
    loginForm.classList.toggle("hidden");

    $("#authTitle").textContent = registering
        ? "Crie sua conta"
        : "Bem-vindo à Nexora";

    $("#authSubtitle").textContent = registering
        ? "Cadastre seu comércio para começar."
        : "Entre para acompanhar as finanças do seu comércio.";

    $("#toggleAuth").textContent = registering
        ? "Já tem conta? Entrar"
        : "Não tem conta? Cadastre-se";

    authMessage.textContent = "";
});

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const data = await api("/auth/login", {
            method: "POST",
            body: JSON.stringify({
                email: $("#loginEmail").value,
                password: $("#loginPassword").value
            })
        });

        showApp(data.user);

    } catch (error) {
        showMessage(authMessage, error.message);
    }
});

registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const data = await api("/auth/register", {
            method: "POST",
            body: JSON.stringify({
                name: $("#registerName").value,
                businessName: $("#businessName").value,
                email: $("#registerEmail").value,
                password: $("#registerPassword").value
            })
        });

        showApp(data.user);

    } catch (error) {
        showMessage(authMessage, error.message);
    }
});

async function loadDashboard() {
    try {
        const data = await api("/dashboard");

        $("#incomeValue").textContent = money(data.income);
        $("#expenseValue").textContent = money(data.expenses);
        $("#balanceValue").textContent = money(data.balance);
        $("#transactionCount").textContent = data.totalTransactions;

    } catch (error) {
        showMessage(appMessage, error.message);
    }
}

async function loadTransactions() {
    try {
        const transactions = await api("/transactions");
        const list = $("#transactionList");

        list.innerHTML = "";

        if (transactions.length === 0) {
            list.textContent = "Nenhuma transação cadastrada.";
            return;
        }

        transactions.forEach((item) => {
            const row = document.createElement("div");
            row.className = "transaction";

            const details = document.createElement("div");
            const title = document.createElement("strong");
            const date = document.createElement("small");

            title.textContent = item.description;
            date.textContent = new Date(
                `${item.transaction_date.slice(0, 10)}T12:00:00`
            ).toLocaleDateString("pt-BR");

            details.append(title, date);

            const value = document.createElement("strong");
            value.className = item.type;
            value.textContent =
                `${item.type === "income" ? "+" : "-"} ${money(item.amount)}`;

            const remove = document.createElement("button");
            remove.className = "delete-button";
            remove.textContent = "Excluir";
            remove.addEventListener("click", () => deleteTransaction(item.id));

            row.append(details, value, remove);
            list.appendChild(row);
        });

    } catch (error) {
        showMessage(appMessage, error.message);
    }
}

$("#transactionForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        await api("/transactions", {
            method: "POST",
            body: JSON.stringify({
                description: $("#description").value,
                type: $("#type").value,
                amount: $("#amount").value,
                transaction_date: $("#transactionDate").value
            })
        });

        event.target.reset();

        $("#transactionDate").value =
            new Date().toLocaleDateString("en-CA");

        showMessage(appMessage, "Transação adicionada.", true);

        await loadDashboard();
        await loadTransactions();

    } catch (error) {
        showMessage(appMessage, error.message);
    }
});

async function deleteTransaction(id) {
    if (!confirm("Deseja realmente excluir esta transação?")) {
        return;
    }

    try {
        await api(`/transactions/${id}`, {
            method: "DELETE"
        });

        showMessage(appMessage, "Transação excluída.", true);

        await loadDashboard();
        await loadTransactions();

    } catch (error) {
        showMessage(appMessage, error.message);
    }
}

document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
        const page = button.dataset.page;

        $("#dashboardPage").classList.toggle(
            "hidden",
            page !== "dashboard"
        );

        $("#transactionsPage").classList.toggle(
            "hidden",
            page !== "transactions"
        );

        document.querySelectorAll(".nav-item").forEach((item) => {
            item.classList.toggle("active", item === button);
        });
    });
});

$("#logoutButton").addEventListener("click", async () => {
    try {
        await api("/auth/logout", { method: "POST" });
        showAuth();
    } catch (error) {
        showMessage(appMessage, error.message);
    }
});

async function initialize() {
    $("#transactionDate").value =
        new Date().toLocaleDateString("en-CA");

    try {
        const data = await api("/auth/me");
        showApp(data.user);
    } catch {
        showAuth();
    }
}

initialize();
