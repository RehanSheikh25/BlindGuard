const express = require('express');
const router = express.Router();
const { getContacts, addContact, deleteContact } = require('../controllers/contactsController');
const { protect } = require('../middleware/authMiddleware');

router.route('/').get(protect, getContacts).post(protect, addContact);
router.route('/:id').delete(protect, deleteContact);

module.exports = router;
