-- Made-up demo data for local development. Never put real client data here.
-- One account running two brands (trucks) that share a catalogue: "Demo Burgers" and "Demo Pizza".
-- Dev sign-in: owner@demo.test / demo-password (owner), staff@demo.test / demo-password (staff).
INSERT INTO tenants (id, slug, name) VALUES ('t_demo', 'demo', 'Demo Street Food');

INSERT INTO brands (id, tenant_id, slug, name, receipt_header, receipt_footer, vat_number, sort) VALUES
  ('b_burgers', 't_demo', 'burgers', 'Demo Burgers', 'Demo Burgers', 'Thanks for visiting!', 'GB000000000', 1),
  ('b_pizza',   't_demo', 'pizza',   'Demo Pizza',   'Demo Pizza',   'See you next time!',   NULL,          2);

INSERT INTO users (id, tenant_id, email, name, role, password_hash) VALUES
  ('u_owner', 't_demo', 'owner@demo.test', 'Olive Owner', 'owner', 'pbkdf2-sha256$100000$Z7ucmf/42odU7yzFdZMwkw==$+FXsJEE4/j/4ORZiJcu15qqgoWKH/+WHsOhE9LEWhYc='),
  ('u_staff', 't_demo', 'staff@demo.test', 'Sam Staff',   'staff', 'pbkdf2-sha256$100000$Z7ucmf/42odU7yzFdZMwkw==$+FXsJEE4/j/4ORZiJcu15qqgoWKH/+WHsOhE9LEWhYc=');

INSERT INTO locations (id, tenant_id, name, address, sort) VALUES
  ('l_market', 't_demo', 'Market Square', '1 Market Square, Demo Town', 1),
  ('l_park',   't_demo', 'Business Park', 'Unit 4, Demo Business Park', 2);

INSERT INTO location_hours (id, tenant_id, location_id, weekday, opens, closes) VALUES
  ('lh_1', 't_demo', 'l_market', 6, '11:00', '15:00'),
  ('lh_2', 't_demo', 'l_market', 6, '17:00', '21:00'),
  ('lh_3', 't_demo', 'l_park',   2, '11:30', '14:00'),
  ('lh_4', 't_demo', 'l_park',   4, '11:30', '14:00');

INSERT INTO tax_rates (id, tenant_id, name, rate_bp, sort) VALUES
  ('tx_standard', 't_demo', 'Standard (20%)', 2000, 1),
  ('tx_zero',     't_demo', 'Zero (0%)',         0, 2);

INSERT INTO categories (id, tenant_id, name, sort) VALUES
  ('c_burgers', 't_demo', 'Burgers', 1),
  ('c_pizza',   't_demo', 'Pizza',   2),
  ('c_sides',   't_demo', 'Sides',   3),
  ('c_drinks',  't_demo', 'Drinks',  4);

INSERT INTO items (id, tenant_id, category_id, name, description, badge, allergens, tags, quick_add, sort) VALUES
  ('i_classic',  't_demo', 'c_burgers', 'Classic Burger', 'Beef patty, lettuce, tomato, house sauce', 'popular', '["gluten","eggs","mustard","sesame"]', '[]', 1, 1),
  ('i_chicken',  't_demo', 'c_burgers', 'Crispy Chicken', 'Buttermilk chicken, slaw, pickles', NULL, '["gluten","milk","eggs","celery"]', '["spicy"]', 1, 2),
  ('i_halloumi', 't_demo', 'c_burgers', 'Halloumi Stack', 'Grilled halloumi, peppers, chilli jam', 'new', '["gluten","milk","sesame"]', '["vegetarian"]', 1, 3),
  ('i_margh',    't_demo', 'c_pizza',   'Margherita', 'Tomato, fior di latte, basil', NULL, '["gluten","milk"]', '["vegetarian"]', 1, 1),
  ('i_pepperoni','t_demo', 'c_pizza',   'Pepperoni', 'Tomato, mozzarella, pepperoni, hot honey', 'sale', '["gluten","milk","sulphites"]', '["spicy"]', 1, 2),
  ('i_fries',    't_demo', 'c_sides',   'Fries', 'Skin-on, sea salt', NULL, '[]', '["vegan","gluten-free"]', 1, 1),
  ('i_loaded',   't_demo', 'c_sides',   'Loaded Fries', 'Cheese sauce, jalapeños, crispy onions', NULL, '["milk","gluten"]', '["vegetarian","spicy"]', 1, 2),
  ('i_rings',    't_demo', 'c_sides',   'Onion Rings', 'Beer battered', NULL, '["gluten","sulphites"]', '["vegan"]', 1, 3),
  ('i_cola',     't_demo', 'c_drinks',  'Cola', '330ml can', NULL, '[]', '["vegan"]', 1, 1),
  ('i_lemon',    't_demo', 'c_drinks',  'Lemonade', 'Cloudy, 330ml can', NULL, '[]', '["vegan"]', 1, 2),
  ('i_water',    't_demo', 'c_drinks',  'Water', '500ml still', NULL, '[]', '["vegan"]', 1, 3);

-- Sizes are variations: Single/Double burger, 10"/12" pizza, Regular/Large fries. Costs are made up;
-- NULL cost = worked out from the recipe.
INSERT INTO variations (id, tenant_id, item_id, name, price_pence, cost_pence, tax_rate_id, sort) VALUES
  ('v_classic_s',  't_demo', 'i_classic',   'Single',  850, NULL, 'tx_standard', 1),
  ('v_classic_d',  't_demo', 'i_classic',   'Double', 1100, NULL, 'tx_standard', 2),
  ('v_chicken',    't_demo', 'i_chicken',   '',        900,  320, 'tx_standard', 1),
  ('v_halloumi',   't_demo', 'i_halloumi',  '',        875,  300, 'tx_standard', 1),
  ('v_margh_10',   't_demo', 'i_margh',     '10 inch', 800,  210, 'tx_standard', 1),
  ('v_margh_12',   't_demo', 'i_margh',     '12 inch',1000,  260, 'tx_standard', 2),
  ('v_pep_10',     't_demo', 'i_pepperoni', '10 inch', 950,  280, 'tx_standard', 1),
  ('v_pep_12',     't_demo', 'i_pepperoni', '12 inch',1150,  340, 'tx_standard', 2),
  ('v_fries_r',    't_demo', 'i_fries',     'Regular', 350,   60, 'tx_standard', 1),
  ('v_fries_l',    't_demo', 'i_fries',     'Large',   450,   80, 'tx_standard', 2),
  ('v_loaded',     't_demo', 'i_loaded',    '',        550,  140, 'tx_standard', 1),
  ('v_rings',      't_demo', 'i_rings',     '',        400,   90, 'tx_standard', 1),
  ('v_cola',       't_demo', 'i_cola',      '',        150, NULL, 'tx_standard', 1),
  ('v_lemon',      't_demo', 'i_lemon',     '',        150, NULL, 'tx_standard', 1),
  ('v_water',      't_demo', 'i_water',     '',        100, NULL, 'tx_standard', 1);

-- Modifier lists: min_select 1 = required; max_select 1 = single choice. Shared across items.
INSERT INTO modifier_lists (id, tenant_id, name, min_select, max_select, display) VALUES
  ('ml_add',      't_demo', 'Add to your burger', 0, 3, 'chips'),
  ('ml_remove',   't_demo', 'Remove',             0, 4, 'chips'),
  ('ml_drink',    't_demo', 'Want a drink?',      0, 1, 'images'),
  ('ml_crust',    't_demo', 'Choose your crust',  1, 1, 'images'),
  ('ml_toppings', 't_demo', 'Extra toppings',     0, 2, 'chips'),
  ('ml_seasoning','t_demo', 'Seasoning',          0, 1, 'chips');

INSERT INTO modifiers (id, tenant_id, list_id, name, price_pence, cost_pence, allergens, is_default, sort) VALUES
  ('m_cheese',     't_demo', 'ml_add',      'Extra cheese',       100, NULL, '["milk"]', 0, 1),
  ('m_bacon',      't_demo', 'ml_add',      'Bacon',              150,   45, '[]', 0, 2),
  ('m_jalapenos',  't_demo', 'ml_add',      'Jalapeños',           50,   10, '[]', 0, 3),
  ('m_avocado',    't_demo', 'ml_add',      'Avocado',            120,   40, '[]', 0, 4),
  ('m_no_onion',   't_demo', 'ml_remove',   'No onion',             0,    0, '[]', 0, 1),
  ('m_no_pickles', 't_demo', 'ml_remove',   'No pickles',           0,    0, '[]', 0, 2),
  ('m_no_sauce',   't_demo', 'ml_remove',   'No sauce',             0,    0, '[]', 0, 3),
  ('m_no_bun',     't_demo', 'ml_remove',   'No bun',               0,    0, '[]', 0, 4),
  ('m_d_cola',     't_demo', 'ml_drink',    'Cola',               120, NULL, '[]', 0, 1),
  ('m_d_lemon',    't_demo', 'ml_drink',    'Lemonade',           120, NULL, '[]', 0, 2),
  ('m_d_water',    't_demo', 'ml_drink',    'Water',               80, NULL, '[]', 0, 3),
  ('m_thin',       't_demo', 'ml_crust',    'Thin',                 0,    0, '[]', 0, 1),
  ('m_regular',    't_demo', 'ml_crust',    'Regular',              0,    0, '[]', 1, 2),
  ('m_stuffed',    't_demo', 'ml_crust',    'Stuffed crust',      200,   50, '["milk"]', 0, 3),
  ('m_olives',     't_demo', 'ml_toppings', 'Olives',              75,   15, '[]', 0, 1),
  ('m_mushrooms',  't_demo', 'ml_toppings', 'Mushrooms',           75,   15, '[]', 0, 2),
  ('m_chillies',   't_demo', 'ml_toppings', 'Fresh chillies',      50,   10, '[]', 0, 3),
  ('m_cajun',      't_demo', 'ml_seasoning','Cajun salt',           0,    0, '["celery"]', 0, 1),
  ('m_truffle',    't_demo', 'ml_seasoning','Truffle & parmesan', 150,   40, '["milk"]', 0, 2);

INSERT INTO item_modifier_lists (tenant_id, item_id, list_id, sort) VALUES
  ('t_demo', 'i_classic',   'ml_add',       1),
  ('t_demo', 'i_classic',   'ml_remove',    2),
  ('t_demo', 'i_classic',   'ml_drink',     3),
  ('t_demo', 'i_chicken',   'ml_add',       1),
  ('t_demo', 'i_chicken',   'ml_remove',    2),
  ('t_demo', 'i_chicken',   'ml_drink',     3),
  ('t_demo', 'i_halloumi',  'ml_add',       1),
  ('t_demo', 'i_halloumi',  'ml_drink',     2),
  ('t_demo', 'i_margh',     'ml_crust',     1),
  ('t_demo', 'i_margh',     'ml_toppings',  2),
  ('t_demo', 'i_pepperoni', 'ml_crust',     1),
  ('t_demo', 'i_pepperoni', 'ml_toppings',  2),
  ('t_demo', 'i_fries',     'ml_seasoning', 1);

-- Per-item overrides: bacon costs more on the chicken burger; the halloumi stack hides avocado.
INSERT INTO item_modifier_overrides (tenant_id, item_id, modifier_id, price_pence, is_default, hidden) VALUES
  ('t_demo', 'i_chicken',  'm_bacon',   200, NULL, 0),
  ('t_demo', 'i_halloumi', 'm_avocado', NULL, NULL, 1);

INSERT INTO menus (id, tenant_id, brand_id, name, is_default) VALUES
  ('mn_burgers', 't_demo', 'b_burgers', 'Main menu', 1),
  ('mn_pizza',   't_demo', 'b_pizza',   'Main menu', 1);

INSERT INTO menu_sections (id, tenant_id, menu_id, name, sort) VALUES
  ('ms_b_burgers', 't_demo', 'mn_burgers', 'Burgers', 1),
  ('ms_b_pizza',   't_demo', 'mn_burgers', 'Pizza',   2),
  ('ms_b_sides',   't_demo', 'mn_burgers', 'Sides',   3),
  ('ms_b_drinks',  't_demo', 'mn_burgers', 'Drinks',  4),
  ('ms_p_pizza',   't_demo', 'mn_pizza',   'Pizza',   1),
  ('ms_p_sides',   't_demo', 'mn_pizza',   'Sides',   2),
  ('ms_p_drinks',  't_demo', 'mn_pizza',   'Drinks',  3);

INSERT INTO menu_items (tenant_id, section_id, item_id, sort) VALUES
  ('t_demo', 'ms_b_burgers', 'i_classic',   1),
  ('t_demo', 'ms_b_burgers', 'i_chicken',   2),
  ('t_demo', 'ms_b_burgers', 'i_halloumi',  3),
  ('t_demo', 'ms_b_pizza',   'i_margh',     1),
  ('t_demo', 'ms_b_pizza',   'i_pepperoni', 2),
  ('t_demo', 'ms_b_sides',   'i_fries',     1),
  ('t_demo', 'ms_b_sides',   'i_loaded',    2),
  ('t_demo', 'ms_b_sides',   'i_rings',     3),
  ('t_demo', 'ms_b_drinks',  'i_cola',      1),
  ('t_demo', 'ms_b_drinks',  'i_lemon',     2),
  ('t_demo', 'ms_b_drinks',  'i_water',     3),
  ('t_demo', 'ms_p_pizza',   'i_margh',     1),
  ('t_demo', 'ms_p_pizza',   'i_pepperoni', 2),
  ('t_demo', 'ms_p_sides',   'i_fries',     1),
  ('t_demo', 'ms_p_drinks',  'i_cola',      1),
  ('t_demo', 'ms_p_drinks',  'i_water',     2);

INSERT INTO sold_out (tenant_id, brand_id, target, target_id, set_by, set_at) VALUES
  ('t_demo', 'b_burgers', 'item',     'i_rings',   'u_staff', 0),
  ('t_demo', 'b_burgers', 'modifier', 'm_avocado', 'u_staff', 0),
  ('t_demo', 'b_pizza',   'modifier', 'm_stuffed', 'u_staff', 0);

-- Ingredients (made-up costs per unit). With 50 patties: 10 single burgers leave 40; 5 doubles leave 30.
INSERT INTO ingredients (id, tenant_id, name, unit, unit_cost_pence, low_stock_at) VALUES
  ('g_patty',  't_demo', 'Beef patties',  'each', 110, 10),
  ('g_bun',    't_demo', 'Brioche buns',  'each',  35, 10),
  ('g_cheese', 't_demo', 'Cheese slices', 'each',  12, 20),
  ('g_cola',   't_demo', 'Cola cans',     'each',  40, 6),
  ('g_lemon',  't_demo', 'Lemonade cans', 'each',  45, 6),
  ('g_water',  't_demo', 'Water bottles', 'each',  25, 6);

INSERT INTO variation_recipes (tenant_id, variation_id, ingredient_id, qty) VALUES
  ('t_demo', 'v_classic_s', 'g_patty',  1),
  ('t_demo', 'v_classic_s', 'g_bun',    1),
  ('t_demo', 'v_classic_s', 'g_cheese', 1),
  ('t_demo', 'v_classic_d', 'g_patty',  2),
  ('t_demo', 'v_classic_d', 'g_bun',    1),
  ('t_demo', 'v_classic_d', 'g_cheese', 2),
  ('t_demo', 'v_chicken',   'g_bun',    1),
  ('t_demo', 'v_halloumi',  'g_bun',    1),
  ('t_demo', 'v_cola',      'g_cola',   1),
  ('t_demo', 'v_lemon',     'g_lemon',  1),
  ('t_demo', 'v_water',     'g_water',  1);

-- Extras add to the recipe, removals take away (never below zero for that ingredient).
INSERT INTO modifier_recipes (tenant_id, modifier_id, ingredient_id, qty) VALUES
  ('t_demo', 'm_cheese',  'g_cheese', 1),
  ('t_demo', 'm_no_bun',  'g_bun',   -1),
  ('t_demo', 'm_d_cola',  'g_cola',   1),
  ('t_demo', 'm_d_lemon', 'g_lemon',  1),
  ('t_demo', 'm_d_water', 'g_water',  1);

-- Stock is per truck. The pizza truck doesn't track patties or buns.
INSERT INTO stock_levels (tenant_id, brand_id, ingredient_id, quantity) VALUES
  ('t_demo', 'b_burgers', 'g_patty',  50),
  ('t_demo', 'b_burgers', 'g_bun',    60),
  ('t_demo', 'b_burgers', 'g_cheese', 100),
  ('t_demo', 'b_burgers', 'g_cola',   24),
  ('t_demo', 'b_burgers', 'g_lemon',  24),
  ('t_demo', 'b_burgers', 'g_water',  24),
  ('t_demo', 'b_pizza',   'g_cola',   24),
  ('t_demo', 'b_pizza',   'g_water',  24);

INSERT INTO order_statuses (id, tenant_id, name, colour, sort, alerting, closed) VALUES
  ('s_new',       't_demo', 'New',              '#f59e0b', 1, 1, 0),
  ('s_preparing', 't_demo', 'Preparing',        '#dc2626', 2, 0, 0),
  ('s_ready',     't_demo', 'Ready to collect', '#16a34a', 3, 0, 0),
  ('s_collected', 't_demo', 'Collected',        '#0f172a', 4, 0, 1);

INSERT INTO reasons (id, tenant_id, kind, label, sort) VALUES
  ('r_v_accident',  't_demo', 'void',   'Accidental order',     1),
  ('r_v_cancelled', 't_demo', 'void',   'Customer cancelled',   2),
  ('r_v_cash',      't_demo', 'void',   'Cash not paid',        3),
  ('r_r_unhappy',   't_demo', 'refund', 'Unsatisfied customer', 1),
  ('r_r_wrong',     't_demo', 'refund', 'Wrong item made',      2),
  ('r_c_staff',     't_demo', 'comp',   'Staff meal',           1),
  ('r_c_comp',      't_demo', 'comp',   'Complimentary',        2),
  ('r_w_dropped',   't_demo', 'waste',  'Dropped / spoiled',    1),
  ('r_w_expired',   't_demo', 'waste',  'Out of date',          2);
