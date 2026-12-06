const sendMail = require('./sendMail');
const receiveMail = require('./receiveMail');

/**
 * MyOwnMail - Main Application
 * Demonstrates sending and receiving emails
 */

console.log('📧 MyOwnMail - Email Application\n');
console.log('=' .repeat(60));

// Display menu
function showMenu() {
  console.log('\nChoose an option:');
  console.log('1. Send a test email');
  console.log('2. Receive emails from inbox');
  console.log('3. Send and receive (demo both features)');
  console.log('\nTo use: node index.js [option]');
  console.log('Example: node index.js 1\n');
}

// Get command line argument
const option = process.argv[2];

switch(option) {
  case '1':
    // Send email example
    console.log('\n📤 Sending email...\n');
    sendMail({
      to: 'recipient@example.com',
      subject: 'Test Email from MyOwnMail',
      text: 'Hello! This is a test email.',
      html: '<h1>Hello!</h1><p>This is a <strong>test email</strong> from MyOwnMail.</p>'
    })
    .then(() => console.log('\n✅ Send operation completed'))
    .catch(err => console.error('\n❌ Send operation failed:', err.message));
    break;

  case '2':
    // Receive emails example
    console.log('\n📥 Receiving emails...\n');
    receiveMail({ maxEmails: 5, markAsRead: false })
      .then(({ emails }) => {
        console.log(`\n✅ Retrieved ${emails.length} email(s)`);
        
        if (emails.length > 0) {
          console.log('\n' + '='.repeat(60));
          emails.forEach((email, index) => {
            console.log(`\nEmail #${index + 1}:`);
            console.log(`  From: ${email.from}`);
            console.log(`  Subject: ${email.subject}`);
            console.log(`  Date: ${email.date}`);
            console.log(`  Attachments: ${email.attachments.length}`);
            console.log('-'.repeat(60));
          });
        }
      })
      .catch(err => console.error('\n❌ Receive operation failed:', err.message));
    break;

  case '3':
    // Demo both features
    console.log('\n🚀 Demonstrating both send and receive features...\n');
    
    // First send an email
    console.log('Step 1: Sending email...');
    sendMail({
      to: 'recipient@example.com',
      subject: 'Demo Email from MyOwnMail',
      text: 'This is a demonstration of MyOwnMail capabilities.',
      html: '<h2>MyOwnMail Demo</h2><p>This demonstrates both <strong>sending</strong> and <strong>receiving</strong> emails.</p>'
    })
    .then(() => {
      console.log('\n✅ Email sent successfully!');
      console.log('\nStep 2: Receiving emails...');
      
      // Then receive emails
      return receiveMail({ maxEmails: 3, markAsRead: false });
    })
    .then(({ emails }) => {
      console.log(`\n✅ Retrieved ${emails.length} email(s)`);
      console.log('\n🎉 Demo completed successfully!');
    })
    .catch(err => {
      console.error('\n❌ Demo failed:', err.message);
    });
    break;

  default:
    showMenu();
    console.log('⚠️  Before using this application:');
    console.log('1. Copy .env.example to .env and add your email credentials');
    console.log('2. Install dependencies: npm install');
    console.log('3. Run: node index.js [1|2|3]\n');
}
