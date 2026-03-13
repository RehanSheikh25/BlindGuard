const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = 'c:\\Users\\patel\\.gemini\\antigravity\\scratch\\BlindGuard\\backend\\blindguard.sqlite';
const db = new sqlite3.Database(dbPath);

console.log('Querying Users...');
db.all("SELECT id, name, phone, role FROM users", [], (err, rows) => {
    if (err) console.error(err);
    else console.log('Users:', JSON.stringify(rows, null, 2));

    console.log('\nQuerying Emergency Contacts...');
    db.all("SELECT * FROM emergency_contacts", [], (err, rows) => {
        if (err) console.error(err);
        else console.log('Contacts:', JSON.stringify(rows, null, 2));
        db.close();
    });
});
