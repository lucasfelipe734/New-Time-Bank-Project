const crypto = require('node:crypto');
const express = require('express');
const path = require('node:path');
const db = require('./models/database');

const app = express();
const port = Number(process.env.PORT) || 8000;
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32);
const sessionLifetimeSeconds = 60 * 60;

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('Defina SESSION_SECRET antes de iniciar em producao.');
}

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.get('/', (_req, res) => res.redirect('/login.html'));

function sign(payload) {
  return crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
}

function issueSession(res, customer) {
  const payload = Buffer.from(JSON.stringify({ cpf: customer.cpf, exp: Date.now() + sessionLifetimeSeconds * 1000 })).toString('base64url');
  const token = payload + '.' + sign(payload);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + sessionLifetimeSeconds + secure);
}

function requireSession(req, res, next) {
  const cookie = req.headers.cookie || '';
  const token = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('session='))?.slice(8);
  if (!token) return res.status(401).json({ success: false, error: 'Entre na sua conta para continuar.' });
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return res.status(401).json({ success: false, error: 'Sessao invalida.' });
  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return res.status(401).json({ success: false, error: 'Sessao invalida.' });
  }
  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!session.cpf || session.exp < Date.now()) return res.status(401).json({ success: false, error: 'Sessao expirada. Entre novamente.' });
    req.user = { cpf: session.cpf };
    return next();
  } catch {
    return res.status(401).json({ success: false, error: 'Sessao invalida.' });
  }
}

const protectedPages = new Set([
  'menu.html', 'telaBoasVindas.html', 'telaPix.html', 'telaTransferencia.html',
  'pagar.html', 'pagando.html', 'comprovante.html', 'comprovantePagar.html',
  'comprovantePix.html', 'comprovanteTransferencia.html', 'confirmacaoPagamento.html',
]);
app.use((req, res, next) => {
  if (!protectedPages.has(path.basename(req.path))) return next();
  return requireSession(req, res, next);
});
app.use(express.static(__dirname));

function hashPassword(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key.toString('hex')));
  });
}

app.post('/dado', async (req, res) => {
  const cpf = String(req.body.cpf || '').replace(/\D/g, '');
  const password = String(req.body.senha || '');
  if (cpf.length !== 11 || password.length < 1 || password.length > 128) {
    return res.status(400).json({ success: false, error: 'CPF ou senha invalido.' });
  }
  try {
    const [rows] = await db.execute('SELECT cpf, nome, saldo, password_salt, password_hash FROM cliente WHERE cpf = ?', [cpf]);
    if (!rows.length) return res.status(401).json({ success: false, error: 'CPF ou senha incorreto.' });
    const customer = rows[0];
    const hash = await hashPassword(password, Buffer.from(customer.password_salt, 'hex'));
    const expected = Buffer.from(customer.password_hash, 'hex');
    const received = Buffer.from(hash, 'hex');
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
      return res.status(401).json({ success: false, error: 'CPF ou senha incorreto.' });
    }
    issueSession(res, customer);
    return res.json({ success: true, nome: customer.nome, saldo: customer.saldo });
  } catch (error) {
    console.error('Falha no login:', error.message);
    return res.status(500).json({ success: false, error: 'Nao foi possivel entrar. Verifique a configuracao do banco.' });
  }
});

app.post('/cadastro', async (req, res) => {
  const { name, dataNasc, email, tipoConta } = req.body;
  const cpf = String(req.body.CPF || req.body.cpf || '').replace(/\D/g, '');
  const password = String(req.body.password || '');
  if (!name || cpf.length !== 11 || !email || !dataNasc || !['1', '2'].includes(String(tipoConta)) || password.length < 8 || password.length > 128) {
    return res.status(400).json({ success: false, error: 'Confira os dados e use uma senha com pelo menos 8 caracteres.' });
  }
  const dateInput = String(dataNasc);
  const isoMatch = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const brMatch = dateInput.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const parsedDate = isoMatch ? dateInput : brMatch ? (brMatch[3] + '-' + brMatch[2] + '-' + brMatch[1]) : null;
  if (!parsedDate || !Number.isFinite(Date.parse(parsedDate + 'T00:00:00Z'))) {
    return res.status(400).json({ success: false, error: 'Data de nascimento invalida.' });
  }
  const salt = crypto.randomBytes(16);
  try {
    const passwordHash = await hashPassword(password, salt);
    await db.execute(
      'INSERT INTO cliente (nome, cpf, dataNasc, email, tipoConta, password_salt, password_hash, chave_pix, saldo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)',
      [String(name).trim(), cpf, parsedDate, String(email).trim().toLowerCase(), String(tipoConta), salt.toString('hex'), passwordHash, cpf],
    );
    return res.status(201).json({ success: true, message: 'Cadastro concluido. Faca login para continuar.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, error: 'CPF ou e-mail ja cadastrado.' });
    console.error('Falha no cadastro:', error.message);
    return res.status(500).json({ success: false, error: 'Nao foi possivel concluir o cadastro.' });
  }
});

app.get('/sessao', requireSession, async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT nome, saldo, conta, tipoConta FROM cliente WHERE cpf = ?', [req.user.cpf]);
    if (!rows.length) return res.status(401).json({ success: false, error: 'Conta nao encontrada.' });
    return res.json({ success: true, ...rows[0] });
  } catch (error) {
    console.error('Falha ao consultar sessao:', error.message);
    return res.status(500).json({ success: false, error: 'Nao foi possivel consultar a conta.' });
  }
});

app.post('/sair', (_req, res) => {
  res.setHeader('Set-Cookie', 'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.status(204).end();
});

async function transfer(req, res, recipientColumn, recipientValue) {
  const amount = Number(req.body.valor);
  const cents = amount * 100;
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(cents) - cents) > 1e-8) {
    return res.status(400).json({ success: false, error: 'Informe um valor positivo com no maximo duas casas decimais.' });
  }
  if (recipientValue === undefined || recipientValue === null || String(recipientValue).trim() === '') {
    return res.status(400).json({ success: false, error: 'Informe a conta de destino.' });
  }
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const destinationField = recipientColumn === 'chave_pix' ? 'chave_pix' : 'conta';
    const query = 'SELECT conta, cpf, saldo, ' + destinationField + ' AS destino FROM cliente WHERE cpf = ? OR ' + recipientColumn + ' = ? ORDER BY conta FOR UPDATE';
    const [rows] = await connection.execute(query, [req.user.cpf, String(recipientValue).trim()]);
    const sender = rows.find((row) => row.cpf === req.user.cpf);
    const receiver = rows.find((row) => String(row.destino) === String(recipientValue).trim() && row.cpf !== req.user.cpf);
    if (!sender || !receiver) throw Object.assign(new Error('Conta de origem ou destino nao encontrada.'), { status: 404 });
    if (Number(sender.saldo) < amount) throw Object.assign(new Error('Saldo insuficiente.'), { status: 400 });
    await connection.execute('UPDATE cliente SET saldo = saldo - ? WHERE conta = ?', [amount, sender.conta]);
    await connection.execute('UPDATE cliente SET saldo = saldo + ? WHERE conta = ?', [amount, receiver.conta]);
    await connection.commit();
    return res.json({ success: true });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Falha na transferencia:', error.message);
    return res.status(error.status || 500).json({ success: false, error: error.status ? error.message : 'Nao foi possivel realizar a transferencia.' });
  } finally {
    if (connection) connection.release();
  }
}

app.post('/transferencia-pix', requireSession, (req, res) => transfer(req, res, 'chave_pix', req.body.chavePixDestinatario));
app.post('/transferencia', requireSession, (req, res) => transfer(req, res, 'conta', req.body.numeroContaDestinatario));

app.get('/informacoes-boleto/:codigoBarras', requireSession, async (req, res) => {
  const code = String(req.params.codigoBarras || '').replace(/\D/g, '');
  if (!code) return res.status(400).json({ success: false, error: 'Codigo de barras invalido.' });
  let connection;
  try {
    connection = await db.getConnection();
    const [rows] = await connection.execute('SELECT cnpj, razaoSocial, valorBoleto, bancoBoleto FROM boleto WHERE codigoBarras = ?', [code]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Boleto nao encontrado.' });
    return res.json({ success: true, ...rows[0] });
  } catch (error) {
    console.error('Falha ao consultar boleto:', error.message);
    return res.status(500).json({ success: false, error: 'Nao foi possivel consultar o boleto.' });
  } finally {
    if (connection) connection.release();
  }
});

app.listen(port, () => console.log('Servidor de demonstracao em http://localhost:' + port));
