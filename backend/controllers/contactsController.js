const Contact = require('../models/Contact');
const User = require('../models/User');

// @desc    Get user's emergency contacts
// @route   GET /api/contacts
// @access  Private
const getContacts = async (req, res) => {
    try {
        const contacts = await Contact.find({ user: req.user._id });
        res.json(contacts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Add a new emergency contact
// @route   POST /api/contacts
// @access  Private
const addContact = async (req, res) => {
    const { name, phone } = req.body;

    try {
        const contact = await Contact.create({
            user: req.user._id,
            name,
            phone,
        });

        res.status(201).json(contact);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Delete an emergency contact
// @route   DELETE /api/contacts/:id
// @access  Private
const deleteContact = async (req, res) => {
    try {
        const contact = await Contact.findById(req.params.id);

        if (!contact) {
            return res.status(404).json({ message: 'Contact not found' });
        }

        if (contact.user.toString() !== req.user._id.toString()) {
            return res.status(401).json({ message: 'Not authorized to delete this contact' });
        }

        await contact.deleteOne();
        res.json({ message: 'Contact removed' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { getContacts, addContact, deleteContact };
