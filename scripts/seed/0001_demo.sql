-- Made-up demo data for local development. Never put real client data here.
INSERT INTO tenants (id, slug, name) VALUES ('t_demo', 'demo', 'The Demo Truck');

INSERT INTO categories (id, tenant_id, name, sort) VALUES
  ('c_burgers', 't_demo', 'Burgers', 1),
  ('c_sides',   't_demo', 'Sides',   2),
  ('c_drinks',  't_demo', 'Drinks',  3);

INSERT INTO products (id, tenant_id, category_id, name, description, price_pence, sold_out, sort) VALUES
  ('p_classic', 't_demo', 'c_burgers', 'Classic Burger',  'Beef patty, lettuce, tomato, house sauce', 850, 0, 1),
  ('p_chicken', 't_demo', 'c_burgers', 'Crispy Chicken',  'Buttermilk chicken, slaw, pickles',        900, 0, 2),
  ('p_veggie',  't_demo', 'c_burgers', 'Halloumi Stack',  'Grilled halloumi, peppers, chilli jam',    875, 0, 3),
  ('p_fries',   't_demo', 'c_sides',   'Fries',           'Skin-on, sea salt',                        350, 0, 1),
  ('p_loaded',  't_demo', 'c_sides',   'Loaded Fries',    'Cheese sauce, jalapeños, crispy onions',   550, 0, 2),
  ('p_rings',   't_demo', 'c_sides',   'Onion Rings',     'Beer battered',                            400, 1, 3),
  ('p_cola',    't_demo', 'c_drinks',  'Cola',            '330ml can',                                150, 0, 1),
  ('p_lemon',   't_demo', 'c_drinks',  'Lemonade',        'Cloudy, 330ml can',                        150, 0, 2),
  ('p_water',   't_demo', 'c_drinks',  'Water',           '500ml still',                              100, 0, 3);

INSERT INTO extras (id, tenant_id, product_id, name, price_pence, sort) VALUES
  ('x_classic_cheese', 't_demo', 'p_classic', 'Extra cheese', 100, 1),
  ('x_classic_bacon',  't_demo', 'p_classic', 'Bacon',        150, 2),
  ('x_classic_patty',  't_demo', 'p_classic', 'Extra patty',  250, 3),
  ('x_chicken_cheese', 't_demo', 'p_chicken', 'Extra cheese', 100, 1),
  ('x_chicken_hot',    't_demo', 'p_chicken', 'Hot sauce',     50, 2),
  ('x_veggie_avo',     't_demo', 'p_veggie',  'Avocado',      120, 1),
  ('x_fries_cajun',    't_demo', 'p_fries',   'Cajun salt',     0, 1);

INSERT INTO order_statuses (id, tenant_id, name, colour, sort, is_closed) VALUES
  ('s_waiting',   't_demo', 'Awaiting prep',   '#64748b', 1, 0),
  ('s_prepping',  't_demo', 'Prepping',        '#d97706', 2, 0),
  ('s_cooking',   't_demo', 'Cooking',         '#dc2626', 3, 0),
  ('s_ready',     't_demo', 'Ready to collect','#16a34a', 4, 0),
  ('s_collected', 't_demo', 'Collected',       '#0f172a', 5, 1);
