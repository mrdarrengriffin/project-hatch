-- Made-up demo data for local development. Never put real client data here.
-- One business with one brand (D35), "Demo Burgers", selling burgers, pizza, sides and drinks.
-- Dev sign-in: owner@demo.test / demo-password (owner), staff@demo.test / demo-password (staff).
INSERT INTO tenants (id, slug, name) VALUES ('t_demo', 'demo', 'Demo Street Food');
-- Optional features (D58): the demo has stock tracking.
INSERT INTO business_features (tenant_id, feature) VALUES ('t_demo', 'stock'), ('t_demo', 'languages'), ('t_demo', 'search');
-- The demo kiosk offers all its languages (#18).
INSERT INTO settings (tenant_id, scope, scope_id, "group", "values", updated_at) VALUES
  ('t_demo', 'account', 't_demo', 'kiosk', '{"offerPolish":true,"offerSpanish":true,"offerFrench":true}', 0);

INSERT INTO brands (id, tenant_id, slug, name, receipt_header, receipt_footer, vat_number, sort) VALUES
  ('b_burgers', 't_demo', 'burgers', 'Demo Burgers', 'Demo Burgers', 'Thanks for visiting!', 'GB000000000', 1);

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
  ('i_margh',    't_demo', 'c_pizza',   'Margherita', 'Tomato, fior di latte, basil', 'popular', '["gluten","milk"]', '["vegetarian"]', 1, 1),
  ('i_pepperoni','t_demo', 'c_pizza',   'Pepperoni', 'Tomato, mozzarella, pepperoni, hot honey', NULL, '["gluten","milk","sulphites"]', '["spicy"]', 1, 2),
  ('i_fries',    't_demo', 'c_sides',   'Fries', 'Skin-on, sea salt', 'popular', '[]', '["vegan","gluten-free"]', 1, 1),
  ('i_loaded',   't_demo', 'c_sides',   'Loaded Fries', 'Cheese sauce, jalapeños, crispy onions', NULL, '["milk","gluten"]', '["vegetarian","spicy"]', 1, 2),
  ('i_rings',    't_demo', 'c_sides',   'Onion Rings', 'Beer battered', NULL, '["gluten","sulphites"]', '["vegan"]', 1, 3),
  ('i_cola',     't_demo', 'c_drinks',  'Cola', '330ml can', 'popular', '[]', '["vegan"]', 1, 1),
  ('i_lemon',    't_demo', 'c_drinks',  'Lemonade', 'Cloudy, 330ml can', NULL, '[]', '["vegan"]', 1, 2),
  ('i_water',    't_demo', 'c_drinks',  'Water', '500ml still', NULL, '[]', '["vegan"]', 1, 3);

-- The demo's allergens have been checked (#46): no "Ask us" on its dishes.
UPDATE items SET allergens_checked = 1 WHERE tenant_id = 't_demo';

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
-- Who each extra suits (#46: a new extra starts as not set, which suits no diet). Bacon suits neither; cheese,
-- stuffed crust and parmesan suit vegetarians (their milk rules vegans out anyway).
UPDATE modifiers SET diet = 'vegan' WHERE tenant_id = 't_demo';
UPDATE modifiers SET diet = 'meat' WHERE tenant_id = 't_demo' AND id = 'm_bacon';
UPDATE modifiers SET diet = 'vegetarian' WHERE tenant_id = 't_demo' AND id IN ('m_cheese', 'm_stuffed', 'm_truffle');
-- On sale (#19): Pepperoni, with no end.
UPDATE variations SET sale_price_pence = 800 WHERE tenant_id = 't_demo' AND id = 'v_pep_10';
UPDATE variations SET sale_price_pence = 1000 WHERE tenant_id = 't_demo' AND id = 'v_pep_12';
-- Icons for sizes and extras (#34).
UPDATE variations SET icon = 'burger-1' WHERE tenant_id = 't_demo' AND id = 'v_classic_s';
UPDATE variations SET icon = 'burger-2' WHERE tenant_id = 't_demo' AND id = 'v_classic_d';
UPDATE variations SET icon = 'pizza-s' WHERE tenant_id = 't_demo' AND id IN ('v_margh_10', 'v_pep_10');
UPDATE variations SET icon = 'pizza-l' WHERE tenant_id = 't_demo' AND id IN ('v_margh_12', 'v_pep_12');
UPDATE variations SET icon = 'fries-m' WHERE tenant_id = 't_demo' AND id = 'v_fries_r';
UPDATE variations SET icon = 'fries-l' WHERE tenant_id = 't_demo' AND id = 'v_fries_l';
UPDATE modifiers SET icon = 'cheese' WHERE tenant_id = 't_demo' AND id = 'm_cheese';
UPDATE modifiers SET icon = 'bacon' WHERE tenant_id = 't_demo' AND id = 'm_bacon';
UPDATE modifiers SET icon = 'jalapeno' WHERE tenant_id = 't_demo' AND id = 'm_jalapenos';
UPDATE modifiers SET icon = 'avocado' WHERE tenant_id = 't_demo' AND id = 'm_avocado';
UPDATE modifiers SET icon = 'no:onion' WHERE tenant_id = 't_demo' AND id = 'm_no_onion';
UPDATE modifiers SET icon = 'no:dip-mayo' WHERE tenant_id = 't_demo' AND id = 'm_no_sauce';
UPDATE modifiers SET icon = 'can' WHERE tenant_id = 't_demo' AND id IN ('m_d_cola', 'm_d_lemon');
UPDATE modifiers SET icon = 'bottle' WHERE tenant_id = 't_demo' AND id = 'm_d_water';
UPDATE modifiers SET icon = 'crust-thin' WHERE tenant_id = 't_demo' AND id = 'm_thin';
UPDATE modifiers SET icon = 'crust-classic' WHERE tenant_id = 't_demo' AND id = 'm_regular';
UPDATE modifiers SET icon = 'crust-stuffed' WHERE tenant_id = 't_demo' AND id = 'm_stuffed';
UPDATE modifiers SET icon = 'mushroom' WHERE tenant_id = 't_demo' AND id = 'm_mushrooms';
UPDATE modifiers SET icon = 'spice-3' WHERE tenant_id = 't_demo' AND id = 'm_chillies';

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
  ('mn_burgers', 't_demo', 'b_burgers', 'Main menu', 1);

INSERT INTO menu_sections (id, tenant_id, menu_id, name, sort) VALUES
  ('ms_b_burgers', 't_demo', 'mn_burgers', 'Burgers', 1),
  ('ms_b_pizza',   't_demo', 'mn_burgers', 'Pizza',   2),
  ('ms_b_sides',   't_demo', 'mn_burgers', 'Sides',   3),
  ('ms_b_drinks',  't_demo', 'mn_burgers', 'Drinks',  4);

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
  ('t_demo', 'ms_b_drinks',  'i_water',     3);

INSERT INTO sold_out (tenant_id, brand_id, target, target_id, set_by, set_at) VALUES
  ('t_demo', 'b_burgers', 'item',     'i_rings',   'u_staff', 0),
  ('t_demo', 'b_burgers', 'modifier', 'm_avocado', 'u_staff', 0);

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

-- Stock levels (made-up).
INSERT INTO stock_levels (tenant_id, brand_id, ingredient_id, quantity) VALUES
  ('t_demo', 'b_burgers', 'g_patty',  50),
  ('t_demo', 'b_burgers', 'g_bun',    60),
  ('t_demo', 'b_burgers', 'g_cheese', 100),
  ('t_demo', 'b_burgers', 'g_cola',   24),
  ('t_demo', 'b_burgers', 'g_lemon',  24),
  ('t_demo', 'b_burgers', 'g_water',  24);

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
  ('r_r_staff',     't_demo', 'refund', 'Staff meal',           3),
  ('r_c_comp',      't_demo', 'comp',   'Complimentary',        1),
  ('r_w_dropped',   't_demo', 'waste',  'Dropped / spoiled',    1),
  ('r_w_expired',   't_demo', 'waste',  'Out of date',          2);
-- The demo menu in the kiosk's other languages (#18); real businesses type their own.
INSERT INTO menu_translations (tenant_id, lang, source, text) VALUES
  ('t_demo', 'pl', 'Burgers', 'Burgery'),
  ('t_demo', 'es', 'Burgers', 'Hamburguesas'),
  ('t_demo', 'fr', 'Pizza', 'Pizzas'),
  ('t_demo', 'pl', 'Sides', 'Dodatki'),
  ('t_demo', 'es', 'Sides', 'Acompañamientos'),
  ('t_demo', 'fr', 'Sides', 'Accompagnements'),
  ('t_demo', 'pl', 'Drinks', 'Napoje'),
  ('t_demo', 'es', 'Drinks', 'Bebidas'),
  ('t_demo', 'fr', 'Drinks', 'Boissons'),
  ('t_demo', 'pl', 'Classic Burger', 'Klasyczny burger'),
  ('t_demo', 'es', 'Classic Burger', 'Hamburguesa clásica'),
  ('t_demo', 'fr', 'Classic Burger', 'Burger classique'),
  ('t_demo', 'pl', 'Crispy Chicken', 'Chrupiący kurczak'),
  ('t_demo', 'es', 'Crispy Chicken', 'Pollo crujiente'),
  ('t_demo', 'fr', 'Crispy Chicken', 'Poulet croustillant'),
  ('t_demo', 'pl', 'Halloumi Stack', 'Burger z halloumi'),
  ('t_demo', 'es', 'Halloumi Stack', 'Hamburguesa de halloumi'),
  ('t_demo', 'fr', 'Halloumi Stack', 'Burger halloumi'),
  ('t_demo', 'pl', 'Lemonade', 'Lemoniada'),
  ('t_demo', 'es', 'Lemonade', 'Limonada'),
  ('t_demo', 'fr', 'Lemonade', 'Limonade'),
  ('t_demo', 'pl', 'Water', 'Woda'),
  ('t_demo', 'es', 'Water', 'Agua'),
  ('t_demo', 'fr', 'Water', 'Eau'),
  ('t_demo', 'pl', 'Fries', 'Frytki'),
  ('t_demo', 'es', 'Fries', 'Patatas fritas'),
  ('t_demo', 'fr', 'Fries', 'Frites'),
  ('t_demo', 'pl', 'Loaded Fries', 'Frytki z dodatkami'),
  ('t_demo', 'es', 'Loaded Fries', 'Patatas cargadas'),
  ('t_demo', 'fr', 'Loaded Fries', 'Frites garnies'),
  ('t_demo', 'pl', 'Onion Rings', 'Krążki cebulowe'),
  ('t_demo', 'es', 'Onion Rings', 'Aros de cebolla'),
  ('t_demo', 'fr', 'Onion Rings', 'Rondelles d’oignon'),
  ('t_demo', 'pl', 'Beef patty, lettuce, tomato, house sauce', 'Kotlet wołowy, sałata, pomidor, sos firmowy'),
  ('t_demo', 'es', 'Beef patty, lettuce, tomato, house sauce', 'Carne de ternera, lechuga, tomate, salsa de la casa'),
  ('t_demo', 'fr', 'Beef patty, lettuce, tomato, house sauce', 'Steak de bœuf, salade, tomate, sauce maison'),
  ('t_demo', 'pl', 'Buttermilk chicken, slaw, pickles', 'Kurczak w maślance, colesław, ogórki konserwowe'),
  ('t_demo', 'es', 'Buttermilk chicken, slaw, pickles', 'Pollo marinado en suero de leche, ensalada de col, pepinillos'),
  ('t_demo', 'fr', 'Buttermilk chicken, slaw, pickles', 'Poulet mariné au babeurre, coleslaw, cornichons'),
  ('t_demo', 'pl', 'Grilled halloumi, peppers, chilli jam', 'Grillowane halloumi, papryka, dżem chili'),
  ('t_demo', 'es', 'Grilled halloumi, peppers, chilli jam', 'Halloumi a la plancha, pimientos, mermelada de chile'),
  ('t_demo', 'fr', 'Grilled halloumi, peppers, chilli jam', 'Halloumi grillé, poivrons, confiture de piment'),
  ('t_demo', 'pl', '330ml can', 'Puszka 330 ml'),
  ('t_demo', 'es', '330ml can', 'Lata de 330 ml'),
  ('t_demo', 'fr', '330ml can', 'Canette de 33 cl'),
  ('t_demo', 'pl', 'Cloudy, 330ml can', 'Mętna, puszka 330 ml'),
  ('t_demo', 'es', 'Cloudy, 330ml can', 'Turbia, lata de 330 ml'),
  ('t_demo', 'fr', 'Cloudy, 330ml can', 'Trouble, canette de 33 cl'),
  ('t_demo', 'pl', '500ml still', 'Niegazowana, 500 ml'),
  ('t_demo', 'es', '500ml still', 'Sin gas, 500 ml'),
  ('t_demo', 'fr', '500ml still', 'Plate, 50 cl'),
  ('t_demo', 'pl', 'Tomato, fior di latte, basil', 'Pomidory, fior di latte, bazylia'),
  ('t_demo', 'es', 'Tomato, fior di latte, basil', 'Tomate, fior di latte, albahaca'),
  ('t_demo', 'fr', 'Tomato, fior di latte, basil', 'Tomate, fior di latte, basilic'),
  ('t_demo', 'pl', 'Tomato, mozzarella, pepperoni, hot honey', 'Pomidory, mozzarella, pepperoni, ostry miód'),
  ('t_demo', 'es', 'Tomato, mozzarella, pepperoni, hot honey', 'Tomate, mozzarella, pepperoni, miel picante'),
  ('t_demo', 'fr', 'Tomato, mozzarella, pepperoni, hot honey', 'Tomate, mozzarella, pepperoni, miel pimenté'),
  ('t_demo', 'pl', 'Skin-on, sea salt', 'Ze skórką, sól morska'),
  ('t_demo', 'es', 'Skin-on, sea salt', 'Con piel, sal marina'),
  ('t_demo', 'fr', 'Skin-on, sea salt', 'Avec la peau, sel de mer'),
  ('t_demo', 'pl', 'Cheese sauce, jalapeños, crispy onions', 'Sos serowy, jalapeño, chrupiąca cebulka'),
  ('t_demo', 'es', 'Cheese sauce, jalapeños, crispy onions', 'Salsa de queso, jalapeños, cebolla crujiente'),
  ('t_demo', 'fr', 'Cheese sauce, jalapeños, crispy onions', 'Sauce fromage, jalapeños, oignons croustillants'),
  ('t_demo', 'pl', 'Beer battered', 'W cieście piwnym'),
  ('t_demo', 'es', 'Beer battered', 'Rebozados con cerveza'),
  ('t_demo', 'fr', 'Beer battered', 'En pâte à la bière'),
  ('t_demo', 'pl', 'Single', 'Pojedynczy'),
  ('t_demo', 'es', 'Single', 'Sencilla'),
  ('t_demo', 'fr', 'Single', 'Simple'),
  ('t_demo', 'pl', 'Double', 'Podwójny'),
  ('t_demo', 'es', 'Double', 'Doble'),
  ('t_demo', 'pl', 'Regular', 'Standardowa'),
  ('t_demo', 'es', 'Regular', 'Normal'),
  ('t_demo', 'fr', 'Regular', 'Classique'),
  ('t_demo', 'pl', 'Large', 'Duża'),
  ('t_demo', 'es', 'Large', 'Grande'),
  ('t_demo', 'fr', 'Large', 'Grande'),
  ('t_demo', 'pl', '10 inch', '25 cm'),
  ('t_demo', 'es', '10 inch', '25 cm'),
  ('t_demo', 'fr', '10 inch', '25 cm'),
  ('t_demo', 'pl', '12 inch', '30 cm'),
  ('t_demo', 'es', '12 inch', '30 cm'),
  ('t_demo', 'fr', '12 inch', '30 cm'),
  ('t_demo', 'pl', 'Add to your burger', 'Dodaj do burgera'),
  ('t_demo', 'es', 'Add to your burger', 'Añade a tu hamburguesa'),
  ('t_demo', 'fr', 'Add to your burger', 'Ajoutez à votre burger'),
  ('t_demo', 'pl', 'Remove', 'Bez'),
  ('t_demo', 'es', 'Remove', 'Quitar'),
  ('t_demo', 'fr', 'Remove', 'Retirer'),
  ('t_demo', 'pl', 'Want a drink?', 'Coś do picia?'),
  ('t_demo', 'es', 'Want a drink?', '¿Quieres una bebida?'),
  ('t_demo', 'fr', 'Want a drink?', 'Une boisson ?'),
  ('t_demo', 'pl', 'Choose your crust', 'Wybierz ciasto'),
  ('t_demo', 'es', 'Choose your crust', 'Elige la masa'),
  ('t_demo', 'fr', 'Choose your crust', 'Choisissez la pâte'),
  ('t_demo', 'pl', 'Extra toppings', 'Dodatkowe składniki'),
  ('t_demo', 'es', 'Extra toppings', 'Ingredientes extra'),
  ('t_demo', 'fr', 'Extra toppings', 'Garnitures en plus'),
  ('t_demo', 'pl', 'Seasoning', 'Przyprawa'),
  ('t_demo', 'es', 'Seasoning', 'Condimento'),
  ('t_demo', 'fr', 'Seasoning', 'Assaisonnement'),
  ('t_demo', 'pl', 'Extra cheese', 'Dodatkowy ser'),
  ('t_demo', 'es', 'Extra cheese', 'Queso extra'),
  ('t_demo', 'fr', 'Extra cheese', 'Fromage en plus'),
  ('t_demo', 'pl', 'Bacon', 'Bekon'),
  ('t_demo', 'es', 'Bacon', 'Beicon'),
  ('t_demo', 'pl', 'Jalapeños', 'Jalapeño'),
  ('t_demo', 'pl', 'Avocado', 'Awokado'),
  ('t_demo', 'es', 'Avocado', 'Aguacate'),
  ('t_demo', 'fr', 'Avocado', 'Avocat'),
  ('t_demo', 'pl', 'Thin', 'Cienkie'),
  ('t_demo', 'es', 'Thin', 'Fina'),
  ('t_demo', 'fr', 'Thin', 'Fine'),
  ('t_demo', 'pl', 'Stuffed crust', 'Z nadziewanym brzegiem'),
  ('t_demo', 'es', 'Stuffed crust', 'Bordes rellenos'),
  ('t_demo', 'fr', 'Stuffed crust', 'Bords farcis'),
  ('t_demo', 'pl', 'No onion', 'Bez cebuli'),
  ('t_demo', 'es', 'No onion', 'Sin cebolla'),
  ('t_demo', 'fr', 'No onion', 'Sans oignon'),
  ('t_demo', 'pl', 'No pickles', 'Bez ogórków'),
  ('t_demo', 'es', 'No pickles', 'Sin pepinillos'),
  ('t_demo', 'fr', 'No pickles', 'Sans cornichons'),
  ('t_demo', 'pl', 'No sauce', 'Bez sosu'),
  ('t_demo', 'es', 'No sauce', 'Sin salsa'),
  ('t_demo', 'fr', 'No sauce', 'Sans sauce'),
  ('t_demo', 'pl', 'No bun', 'Bez bułki'),
  ('t_demo', 'es', 'No bun', 'Sin pan'),
  ('t_demo', 'fr', 'No bun', 'Sans pain'),
  ('t_demo', 'pl', 'Cajun salt', 'Sól cajun'),
  ('t_demo', 'es', 'Cajun salt', 'Sal cajún'),
  ('t_demo', 'fr', 'Cajun salt', 'Sel cajun'),
  ('t_demo', 'pl', 'Truffle & parmesan', 'Trufla i parmezan'),
  ('t_demo', 'es', 'Truffle & parmesan', 'Trufa y parmesano'),
  ('t_demo', 'fr', 'Truffle & parmesan', 'Truffe et parmesan'),
  ('t_demo', 'pl', 'Olives', 'Oliwki'),
  ('t_demo', 'es', 'Olives', 'Aceitunas'),
  ('t_demo', 'pl', 'Mushrooms', 'Pieczarki'),
  ('t_demo', 'es', 'Mushrooms', 'Champiñones'),
  ('t_demo', 'fr', 'Mushrooms', 'Champignons'),
  ('t_demo', 'pl', 'Fresh chillies', 'Świeże chili'),
  ('t_demo', 'es', 'Fresh chillies', 'Guindillas frescas'),
  ('t_demo', 'fr', 'Fresh chillies', 'Piments frais');
