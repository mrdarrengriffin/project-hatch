-- Made-up demo data for local development. Never put real client data here.
INSERT INTO tenants (id, slug, name) VALUES ('t_demo', 'demo', 'The Demo Truck');

INSERT INTO categories (id, tenant_id, name, sort) VALUES
  ('c_burgers', 't_demo', 'Burgers', 1),
  ('c_pizza',   't_demo', 'Pizza',   2),
  ('c_sides',   't_demo', 'Sides',   3),
  ('c_drinks',  't_demo', 'Drinks',  4);

INSERT INTO products (id, tenant_id, category_id, name, description, price_pence, sold_out, sort, badge, allergens, tags) VALUES
  ('p_classic',  't_demo', 'c_burgers', 'Classic Burger',   'Beef patty, lettuce, tomato, house sauce',   850, 0, 1, 'popular', '["gluten","milk","eggs","mustard","sesame"]', '[]'),
  ('p_chicken',  't_demo', 'c_burgers', 'Crispy Chicken',   'Buttermilk chicken, slaw, pickles',          900, 0, 2, NULL,      '["gluten","milk","eggs","celery"]',          '["spicy"]'),
  ('p_halloumi', 't_demo', 'c_burgers', 'Halloumi Stack',   'Grilled halloumi, peppers, chilli jam',      875, 0, 3, 'new',     '["gluten","milk","sesame"]',                 '["vegetarian"]'),
  ('p_margh',    't_demo', 'c_pizza',   'Margherita',       'Tomato, fior di latte, basil',               800, 0, 1, NULL,      '["gluten","milk"]',                          '["vegetarian"]'),
  ('p_pepperoni','t_demo', 'c_pizza',   'Pepperoni',        'Tomato, mozzarella, pepperoni, hot honey',   950, 0, 2, 'sale',    '["gluten","milk","sulphites"]',              '["spicy"]'),
  ('p_fries',    't_demo', 'c_sides',   'Fries',            'Skin-on, sea salt',                          350, 0, 1, NULL,      '[]',                                         '["vegan","gluten-free"]'),
  ('p_loaded',   't_demo', 'c_sides',   'Loaded Fries',     'Cheese sauce, jalapeños, crispy onions',     550, 0, 2, NULL,      '["milk","gluten"]',                          '["vegetarian","spicy"]'),
  ('p_rings',    't_demo', 'c_sides',   'Onion Rings',      'Beer battered',                              400, 1, 3, NULL,      '["gluten","sulphites"]',                     '["vegan"]'),
  ('p_cola',     't_demo', 'c_drinks',  'Cola',             '330ml can',                                  150, 0, 1, NULL,      '[]',                                         '["vegan"]'),
  ('p_lemon',    't_demo', 'c_drinks',  'Lemonade',         'Cloudy, 330ml can',                          150, 0, 2, NULL,      '[]',                                         '["vegan"]'),
  ('p_water',    't_demo', 'c_drinks',  'Water',            '500ml still',                                100, 0, 3, NULL,      '[]',                                         '["vegan"]');

-- Option groups: min_select 1 = required; max_select 1 = single choice. Groups are shared across products.
INSERT INTO option_groups (id, tenant_id, name, min_select, max_select, show_images) VALUES
  ('g_patty',   't_demo', 'Make it a',              1, 1, 0),
  ('g_add',     't_demo', 'Add to your burger',     0, 3, 0),
  ('g_remove',  't_demo', 'Remove',                 0, 4, 0),
  ('g_drink',   't_demo', 'Want a drink?',          0, 1, 1),
  ('g_crust',   't_demo', 'Choose your crust',      1, 1, 1),
  ('g_toppings','t_demo', 'Extra toppings',         0, 2, 0),
  ('g_seasoning','t_demo','Seasoning',              0, 1, 0);

INSERT INTO options (id, tenant_id, group_id, name, price_pence, sold_out, is_default, sort) VALUES
  ('o_single',     't_demo', 'g_patty',    'Single',          0, 0, 1, 1),
  ('o_double',     't_demo', 'g_patty',    'Double',        250, 0, 0, 2),
  ('o_cheese',     't_demo', 'g_add',      'Extra cheese',  100, 0, 0, 1),
  ('o_bacon',      't_demo', 'g_add',      'Bacon',         150, 0, 0, 2),
  ('o_jalapenos',  't_demo', 'g_add',      'Jalapeños',      50, 0, 0, 3),
  ('o_avocado',    't_demo', 'g_add',      'Avocado',       120, 1, 0, 4),
  ('o_no_onion',   't_demo', 'g_remove',   'No onion',        0, 0, 0, 1),
  ('o_no_pickles', 't_demo', 'g_remove',   'No pickles',      0, 0, 0, 2),
  ('o_no_sauce',   't_demo', 'g_remove',   'No sauce',        0, 0, 0, 3),
  ('o_no_bun',     't_demo', 'g_remove',   'No bun',          0, 0, 0, 4),
  ('o_d_cola',     't_demo', 'g_drink',    'Cola',          120, 0, 0, 1),
  ('o_d_lemon',    't_demo', 'g_drink',    'Lemonade',      120, 0, 0, 2),
  ('o_d_water',    't_demo', 'g_drink',    'Water',          80, 0, 0, 3),
  ('o_thin',       't_demo', 'g_crust',    'Thin',            0, 0, 0, 1),
  ('o_regular',    't_demo', 'g_crust',    'Regular',         0, 0, 1, 2),
  ('o_stuffed',    't_demo', 'g_crust',    'Stuffed crust', 200, 1, 0, 3),
  ('o_olives',     't_demo', 'g_toppings', 'Olives',         75, 0, 0, 1),
  ('o_mushrooms',  't_demo', 'g_toppings', 'Mushrooms',      75, 0, 0, 2),
  ('o_chillies',   't_demo', 'g_toppings', 'Fresh chillies', 50, 0, 0, 3),
  ('o_cajun',      't_demo', 'g_seasoning','Cajun salt',      0, 0, 0, 1),
  ('o_truffle',    't_demo', 'g_seasoning','Truffle & parmesan', 150, 0, 0, 2);

INSERT INTO product_option_groups (tenant_id, product_id, group_id, sort) VALUES
  ('t_demo', 'p_classic',   'g_patty',     1),
  ('t_demo', 'p_classic',   'g_add',       2),
  ('t_demo', 'p_classic',   'g_remove',    3),
  ('t_demo', 'p_classic',   'g_drink',     4),
  ('t_demo', 'p_chicken',   'g_add',       1),
  ('t_demo', 'p_chicken',   'g_remove',    2),
  ('t_demo', 'p_chicken',   'g_drink',     3),
  ('t_demo', 'p_halloumi',  'g_add',       1),
  ('t_demo', 'p_halloumi',  'g_drink',     2),
  ('t_demo', 'p_margh',     'g_crust',     1),
  ('t_demo', 'p_margh',     'g_toppings',  2),
  ('t_demo', 'p_pepperoni', 'g_crust',     1),
  ('t_demo', 'p_pepperoni', 'g_toppings',  2),
  ('t_demo', 'p_fries',     'g_seasoning', 1);

INSERT INTO order_statuses (id, tenant_id, name, colour, sort, is_closed) VALUES
  ('s_waiting',   't_demo', 'Awaiting prep',   '#64748b', 1, 0),
  ('s_prepping',  't_demo', 'Prepping',        '#d97706', 2, 0),
  ('s_cooking',   't_demo', 'Cooking',         '#dc2626', 3, 0),
  ('s_ready',     't_demo', 'Ready to collect','#16a34a', 4, 0),
  ('s_collected', 't_demo', 'Collected',       '#0f172a', 5, 1);
