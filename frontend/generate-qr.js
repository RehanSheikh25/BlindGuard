const qrcode = require('qrcode-terminal');

const url = 'blindguard://login'; // Or exp://<your-ip>:8081/--/login for Expo Go

console.log(`Generating QR Code for: ${url}\n`);

qrcode.generate(url, { small: true }, function (qrcode) {
    console.log(qrcode);
});
