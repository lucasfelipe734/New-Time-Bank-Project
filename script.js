const loginForm = document.getElementById('meuForm');

loginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.getElementById('login-message');
  const data = Object.fromEntries(new FormData(loginForm));

  try {
    const response = await fetch('/dado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Nao foi possivel entrar.');
    sessionStorage.setItem('nomeDoCliente', result.nome);
    window.location.href = '/menu.html';
  } catch (error) {
    message.textContent = error.message;
  }
});