-- Reference data (LLD §3.4). Names are editable later; confirm the official English building names.
-- short_name_th is the chip label under a heading; everything else uses name_th (LLD §11.8).

-- migrate:up

INSERT INTO categories (slug, name_th, short_name_th, name_en, sort_order) VALUES
  ('electronics', 'อิเล็กทรอนิกส์',           'อิเล็กทรอนิกส์', 'Electronics',            1),
  ('appliances',  'เครื่องใช้ไฟฟ้า',           'เครื่องใช้ไฟฟ้า', 'Appliances',             2),
  ('furniture',   'เฟอร์นิเจอร์',              'เฟอร์นิเจอร์',   'Furniture',              3),
  ('books',       'หนังสือและอุปกรณ์การเรียน', 'หนังสือ',        'Books & Study',          4),
  ('clothing',    'เสื้อผ้าและเครื่องประดับ',  'เสื้อผ้า',        'Clothing & Accessories', 5),
  ('shoes',       'รองเท้า',                   'รองเท้า',        'Shoes',                  6),
  ('bags',        'กระเป๋า',                   'กระเป๋า',        'Bags',                   7),
  ('beauty',      'ความงามและของใช้ส่วนตัว',   'ความงาม',        'Beauty & Personal Care', 8),  -- facial foam, skincare, shampoo; prescription creams stay prohibited (HLD §3.6)
  ('kitchen',     'ของใช้ในครัว',              'ของใช้ในครัว',   'Kitchenware',            9),
  ('sports',      'กีฬาและนันทนาการ',          'กีฬา',           'Sports & Leisure',       10),
  ('other',       'อื่น ๆ',                    'อื่น ๆ',          'Other',                  99);

INSERT INTO dorm_buildings (slug, name_th, short_name_th, name_en, sort_order) VALUES
  ('champi',    'ตึกจำปี',    'จำปี',    'Champi',    1),
  ('champa',    'ตึกจำปา',    'จำปา',    'Champa',    2),
  ('phutson',   'ตึกพุดซ้อน', 'พุดซ้อน', 'Phutson',   3),
  ('phuttan',   'ตึกพุดตาน',  'พุดตาน',  'Phuttan',   4),
  ('chuanchom', 'ตึกชวนชม',   'ชวนชม',   'Chuanchom', 5),
  ('other',     'อื่น ๆ',      'อื่น ๆ',   'Other',     99);

-- migrate:down

DELETE FROM dorm_buildings WHERE slug IN ('champi', 'champa', 'phutson', 'phuttan', 'chuanchom', 'other');
DELETE FROM categories WHERE slug IN
  ('electronics', 'appliances', 'furniture', 'books', 'clothing', 'shoes', 'bags', 'beauty', 'kitchen', 'sports', 'other');
