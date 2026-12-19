-- Phone ordering (#29): the demo business has the feature, switched on.
INSERT INTO business_features (tenant_id, feature) VALUES ('t_demo', 'phone');
INSERT INTO settings (tenant_id, scope, scope_id, "group", "values", updated_at) VALUES
  ('t_demo', 'account', 't_demo', 'phone', '{"enabled":true}', 0);
