-- #31: like the old kitchen display, no separate "Ready to collect" step. Collected (green) takes an order off the board.
UPDATE orders SET status_id = 's_collected' WHERE tenant_id = 't_demo' AND status_id = 's_ready';
DELETE FROM order_statuses WHERE tenant_id = 't_demo' AND id = 's_ready';
UPDATE order_statuses SET colour = '#16a34a' WHERE tenant_id = 't_demo' AND id = 's_collected';
