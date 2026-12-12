const express = require('express');
const admin = require('./admin.controller');
const { requireAdmin } = require('../../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

router.get('/stats', admin.getStats);
router.get('/analytics', admin.getAnalytics);
router.get('/activity', admin.listActivity);
router.get('/users', admin.listUsers);
router.patch('/users/:userId', admin.updateUser);
router.get('/users/:userId/delete-preview', admin.previewDeleteUser);
router.delete('/users/:userId', admin.deleteUser);

module.exports = router;
