-- Made-up platform user for the Console (issue #12), local development only.
-- Dev sign-in at http://console.localhost:4380: console@demo.test / demo-password.
INSERT INTO users (id, tenant_id, email, name, role, password_hash) VALUES
  ('u_platform', NULL, 'console@demo.test', 'Pat Platform', 'platform', 'pbkdf2-sha256$100000$Z7ucmf/42odU7yzFdZMwkw==$+FXsJEE4/j/4ORZiJcu15qqgoWKH/+WHsOhE9LEWhYc=');
