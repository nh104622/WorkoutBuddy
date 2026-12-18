import { createServer } from 'node:net';

export async function startMailbox() {
  const port = Number(process.env.WORKOUTBUDDY_TEST_SMTP_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Set WORKOUTBUDDY_TEST_SMTP_PORT to the loopback SMTP test port.');
  }
  const messages = [];
  const server = createServer((socket) => {
    socket.on('error', (error) => {
      if (error.code !== 'ECONNRESET') server.emit('error', error);
    });
    let buffer = '';
    let data = null;
    socket.write('220 localhost test mailbox\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let end;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data !== null) {
          if (line === '.') {
            messages.push(data.join('\r\n'));
            data = null;
            socket.write('250 accepted\r\n');
          } else {
            data.push(line);
          }
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250 localhost\r\n');
        else if (/^(MAIL FROM|RCPT TO|RSET)/i.test(line)) socket.write('250 ok\r\n');
        else if (/^DATA/i.test(line)) { data = []; socket.write('354 send data\r\n'); }
        else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    take() {
      const message = messages.shift();
      if (!message) throw new Error('No message was received.');
      const unfolded = message.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      const match = unfolded.match(/https?:\/\/[^\s]+\/account-action\.html#[^\s]+/);
      if (!match) throw new Error('No account action link in message.');
      const url = new URL(match[0]);
      return Object.fromEntries(new URLSearchParams(url.hash.slice(1)));
    },
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}
