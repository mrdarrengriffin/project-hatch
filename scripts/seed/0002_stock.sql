-- Made-up demo stock and recipes. With 50 patties: 10 Classic Burgers leave 40; 5 more "Double" leave 30.
INSERT INTO stock_items (id, tenant_id, name, quantity, unit, low_stock_at) VALUES
  ('st_patty',  't_demo', 'Beef patties',  50, 'each', 10),
  ('st_bun',    't_demo', 'Brioche buns',  60, 'each', 10),
  ('st_cheese', 't_demo', 'Cheese slices', 100, 'each', 20),
  ('st_cola',   't_demo', 'Cola cans',     24, 'each', 6),
  ('st_lemon',  't_demo', 'Lemonade cans', 24, 'each', 6),
  ('st_water',  't_demo', 'Water bottles', 24, 'each', 6);

INSERT INTO product_stock (tenant_id, product_id, stock_item_id, qty) VALUES
  ('t_demo', 'p_classic',  'st_patty',  1),
  ('t_demo', 'p_classic',  'st_bun',    1),
  ('t_demo', 'p_classic',  'st_cheese', 1),
  ('t_demo', 'p_chicken',  'st_bun',    1),
  ('t_demo', 'p_halloumi', 'st_bun',    1),
  ('t_demo', 'p_cola',     'st_cola',   1),
  ('t_demo', 'p_lemon',    'st_lemon',  1),
  ('t_demo', 'p_water',    'st_water',  1);

-- Extras add to the recipe, removals take away (never below zero for that item).
INSERT INTO option_stock (tenant_id, option_id, stock_item_id, qty) VALUES
  ('t_demo', 'o_double',  'st_patty',  1),
  ('t_demo', 'o_cheese',  'st_cheese', 1),
  ('t_demo', 'o_no_bun',  'st_bun',   -1),
  ('t_demo', 'o_d_cola',  'st_cola',   1),
  ('t_demo', 'o_d_lemon', 'st_lemon',  1),
  ('t_demo', 'o_d_water', 'st_water',  1);
