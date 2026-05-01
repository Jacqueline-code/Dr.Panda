<?php
/**
 * DR. PANDA  ·  php/notifications.php
 * ─────────────────────────────────────────────────────────────
 *   GET  /php/notifications.php           — my notifications (newest first)
 *   GET  /php/notifications.php?unread=1  — unread count only (for badge poll)
 *   POST /php/notifications.php?action=read — mark all mine as read
 */
require_once __DIR__ . '/db.php';

$user   = require_auth();
$action = $_GET['action'] ?? '';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {

    // Unread count — called every 30 s by the JS badge poller
    if (isset($_GET['unread'])) {
        $r = row(
            'SELECT COUNT(*) AS n FROM notifications
             WHERE for_user = ? AND is_read = 0',
            'i', $user['id']
        );
        ok(['unread' => (int)($r['n'] ?? 0)]);
    }

    // Full list — fetched when the user opens the notification panel
    $notifs = rows(
        'SELECT id, type, title, body, is_read, created_at
         FROM notifications
         WHERE for_user = ?
         ORDER BY created_at DESC
         LIMIT 50',
        'i', $user['id']
    );
    ok(['notifications' => $notifs]);
}

allow_method('POST');

if ($action === 'read') {
    exec_sql(
        'UPDATE notifications SET is_read = 1 WHERE for_user = ?',
        'i', $user['id']
    );
    ok();
}

fail('Unknown action.', 404);
