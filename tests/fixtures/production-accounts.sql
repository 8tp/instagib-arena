-- Made-up accounts in a database written by the game that was live on 25 December 2026 (e42e12a):
-- sales, trades of every kind, two ranked matches. tests/account-delete.test.ts opens it with this build.
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE instagib_stats (
  player_id TEXT PRIMARY KEY,
  user_name TEXT NOT NULL,
  total_kills INTEGER NOT NULL DEFAULT 0,
  total_deaths INTEGER NOT NULL DEFAULT 0,
  total_games INTEGER NOT NULL DEFAULT 0,
  total_wins INTEGER NOT NULL DEFAULT 0,
  best_kill_streak INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  shots_fired INTEGER NOT NULL DEFAULT 0,
  shots_hit INTEGER NOT NULL DEFAULT 0,
  best_accuracy REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, total_xp INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1, credits INTEGER NOT NULL DEFAULT 0, unlocked TEXT NOT NULL DEFAULT '[]', equipped TEXT NOT NULL DEFAULT '{}', first_win_day INTEGER NOT NULL DEFAULT 0, road_level INTEGER NOT NULL DEFAULT 1, case_keys INTEGER NOT NULL DEFAULT 0, offline_day INTEGER NOT NULL DEFAULT 0, offline_xp INTEGER NOT NULL DEFAULT 0, free_rolls INTEGER NOT NULL DEFAULT 0, econ_v3 INTEGER NOT NULL DEFAULT 0, legacy_unlocked TEXT NOT NULL DEFAULT '[]', equipped_items TEXT NOT NULL DEFAULT '{}', last_spin_day TEXT NOT NULL DEFAULT '', last_daily_case TEXT NOT NULL DEFAULT '');
INSERT INTO instagib_stats VALUES('old_fresh','OldFresh',0,0,0,0,0,0,0,0,0.0,1798162191224,1798162191224,0,1,325,'[]','{}',0,1,0,0,0,3,1,'[]','{}','','');
INSERT INTO instagib_stats VALUES('old_one','old_one',3,8,1,0,1,2,40,9,22.5,1798162191228,1790856000000,80,1,333,'[]','{}',0,1,0,0,0,3,1,'[]','{}','','');
INSERT INTO instagib_stats VALUES('old_mid','old_mid',270,240,30,30,3,60,1200,270,22.5,1798162191241,1791691200000,100000,21,14290,'[]','{}',20261011,21,0,0,0,9,1,'[]','{}','','');
INSERT INTO instagib_stats VALUES('old_vet','old_vet',1500,480,60,60,12,540,3660,1500,41.0,1798162191267,1792555200000,100000,52,23957,'[]','{}',20261021,52,0,0,0,12,1,'[]','{"face":"ZhDkMhptjiOc","back":"27ePBVzp3pMp","finish":"7Fe7EqOd075E","beam":"W7wc-aJt6_fy","dye":"0BawK15AxzyG","card":"def:card.cyber","title":"def:title.executioner"}','','');
INSERT INTO instagib_stats VALUES('old_max','old_max',504,192,24,0,21,48,960,528,55.0,1798162191292,1791518400000,139532,74,23163,'[]','{}',0,74,0,0,0,18,1,'[]','{}','','');
INSERT INTO instagib_stats VALUES('old_staff','old_staff',108,96,12,0,3,24,480,108,22.5,1798162191300,1791172800000,4996,11,743,'[]','{}',0,11,0,0,0,4,1,'[]','{}','','');
CREATE TABLE instagib_period_stats (
  player_id        TEXT NOT NULL,
  period_key       TEXT NOT NULL,
  user_name        TEXT NOT NULL,
  total_kills      INTEGER NOT NULL DEFAULT 0,
  total_deaths     INTEGER NOT NULL DEFAULT 0,
  total_games      INTEGER NOT NULL DEFAULT 0,
  total_wins       INTEGER NOT NULL DEFAULT 0,
  best_kill_streak INTEGER NOT NULL DEFAULT 0,
  headshots        INTEGER NOT NULL DEFAULT 0,
  best_accuracy    REAL NOT NULL DEFAULT 0,
  updated_at       INTEGER NOT NULL,
  PRIMARY KEY (player_id, period_key)
);
INSERT INTO instagib_period_stats VALUES('old_one','d:20261001','old_one',3,8,1,0,1,2,22.5,1790856000000);
INSERT INTO instagib_period_stats VALUES('old_one','w:20260928','old_one',3,8,1,0,1,2,22.5,1790856000000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261001','old_mid',18,16,2,2,3,4,22.5,1790884800000);
INSERT INTO instagib_period_stats VALUES('old_mid','w:20260928','old_mid',99,88,11,11,3,22,22.5,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261002','old_mid',27,24,3,3,3,6,22.5,1790971200000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261003','old_mid',27,24,3,3,3,6,22.5,1791057600000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261004','old_mid',27,24,3,3,3,6,22.5,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261005','old_mid',27,24,3,3,3,6,22.5,1791230400000);
INSERT INTO instagib_period_stats VALUES('old_mid','w:20261005','old_mid',171,152,19,19,3,38,22.5,1791691200000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261006','old_mid',27,24,3,3,3,6,22.5,1791316800000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261007','old_mid',27,24,3,3,3,6,22.5,1791403200000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261008','old_mid',27,24,3,3,3,6,22.5,1791489600000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261009','old_mid',27,24,3,3,3,6,22.5,1791576000000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261010','old_mid',27,24,3,3,3,6,22.5,1791662400000);
INSERT INTO instagib_period_stats VALUES('old_mid','d:20261011','old_mid',9,8,1,1,3,2,22.5,1791691200000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261001','old_vet',50,16,2,2,12,18,41.0,1790884800000);
INSERT INTO instagib_period_stats VALUES('old_vet','w:20260928','old_vet',275,88,11,11,12,99,41.0,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261002','old_vet',75,24,3,3,12,27,41.0,1790971200000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261003','old_vet',75,24,3,3,12,27,41.0,1791057600000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261004','old_vet',75,24,3,3,12,27,41.0,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261005','old_vet',75,24,3,3,12,27,41.0,1791230400000);
INSERT INTO instagib_period_stats VALUES('old_vet','w:20261005','old_vet',525,168,21,21,12,189,41.0,1791748800000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261006','old_vet',75,24,3,3,12,27,41.0,1791316800000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261007','old_vet',75,24,3,3,12,27,41.0,1791403200000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261008','old_vet',75,24,3,3,12,27,41.0,1791489600000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261009','old_vet',75,24,3,3,12,27,41.0,1791576000000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261010','old_vet',75,24,3,3,12,27,41.0,1791662400000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261011','old_vet',75,24,3,3,12,27,41.0,1791748800000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261012','old_vet',75,24,3,3,12,27,41.0,1791835200000);
INSERT INTO instagib_period_stats VALUES('old_vet','w:20261012','old_vet',525,168,21,21,12,189,41.0,1792353600000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261013','old_vet',75,24,3,3,12,27,41.0,1791921600000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261014','old_vet',75,24,3,3,12,27,41.0,1792008000000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261015','old_vet',75,24,3,3,12,27,41.0,1792094400000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261016','old_vet',75,24,3,3,12,27,41.0,1792180800000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261017','old_vet',75,24,3,3,12,27,41.0,1792267200000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261018','old_vet',75,24,3,3,12,27,41.0,1792353600000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261019','old_vet',75,24,3,3,12,27,41.0,1792440000000);
INSERT INTO instagib_period_stats VALUES('old_vet','w:20261019','old_vet',175,56,7,7,12,63,41.0,1792555200000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261020','old_vet',75,24,3,3,12,27,41.0,1792526400000);
INSERT INTO instagib_period_stats VALUES('old_vet','d:20261021','old_vet',25,8,1,1,12,9,41.0,1792555200000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261001','old_max',42,16,2,0,21,4,55.0,1790884800000);
INSERT INTO instagib_period_stats VALUES('old_max','w:20260928','old_max',231,88,11,0,21,22,55.0,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261002','old_max',63,24,3,0,21,6,55.0,1790971200000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261003','old_max',63,24,3,0,21,6,55.0,1791057600000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261004','old_max',63,24,3,0,21,6,55.0,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261005','old_max',63,24,3,0,21,6,55.0,1791230400000);
INSERT INTO instagib_period_stats VALUES('old_max','w:20261005','old_max',273,104,13,0,21,26,55.0,1791518400000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261006','old_max',63,24,3,0,21,6,55.0,1791316800000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261007','old_max',63,24,3,0,21,6,55.0,1791403200000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261008','old_max',63,24,3,0,21,6,55.0,1791489600000);
INSERT INTO instagib_period_stats VALUES('old_max','d:20261009','old_max',21,8,1,0,21,2,55.0,1791518400000);
INSERT INTO instagib_period_stats VALUES('old_staff','d:20261001','old_staff',18,16,2,0,3,4,22.5,1790884800000);
INSERT INTO instagib_period_stats VALUES('old_staff','w:20260928','old_staff',99,88,11,0,3,22,22.5,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_staff','d:20261002','old_staff',27,24,3,0,3,6,22.5,1790971200000);
INSERT INTO instagib_period_stats VALUES('old_staff','d:20261003','old_staff',27,24,3,0,3,6,22.5,1791057600000);
INSERT INTO instagib_period_stats VALUES('old_staff','d:20261004','old_staff',27,24,3,0,3,6,22.5,1791144000000);
INSERT INTO instagib_period_stats VALUES('old_staff','d:20261005','old_staff',9,8,1,0,3,2,22.5,1791172800000);
INSERT INTO instagib_period_stats VALUES('old_staff','w:20261005','old_staff',9,8,1,0,3,2,22.5,1791172800000);
CREATE TABLE instagib_users (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  pw_hash        TEXT NOT NULL,
  pw_salt        TEXT NOT NULL,
  email          TEXT,
  created_at     INTEGER NOT NULL
, is_admin INTEGER NOT NULL DEFAULT 0, is_verified INTEGER NOT NULL DEFAULT 0);
INSERT INTO instagib_users VALUES('old_fresh','OldFresh','oldfresh','00','x',NULL,1700000000000,0,0);
INSERT INTO instagib_users VALUES('old_one','OldOne','oldone','00','x',NULL,1700000000000,0,0);
INSERT INTO instagib_users VALUES('old_mid','OldMid','oldmid','00','x',NULL,1700000000000,0,0);
INSERT INTO instagib_users VALUES('old_vet','OldVet','oldvet','00','x',NULL,1700000000000,0,0);
INSERT INTO instagib_users VALUES('old_max','OldMax','oldmax','00','x',NULL,1700000000000,0,0);
INSERT INTO instagib_users VALUES('old_staff','OldStaff','oldstaff','00','x',NULL,1700000000000,1,0);
CREATE TABLE instagib_sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL
, token_hashed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE instagib_items (
  uid        TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL,
  def        TEXT NOT NULL,
  mint       INTEGER NOT NULL,
  quality    TEXT NOT NULL DEFAULT '[]',
  attrs      TEXT NOT NULL DEFAULT '{}',
  origin     TEXT NOT NULL,
  tradable   INTEGER NOT NULL DEFAULT 1,
  state      TEXT NOT NULL DEFAULT 'owned',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO instagib_items VALUES('ZCSbEy3jqh8b','old_mid','hat.baseball',1,'[]','{}','road',0,'owned',1798162191242,1798162191242);
INSERT INTO instagib_items VALUES('nQO7sfY1phMr','old_mid','emote.salute',1,'[]','{}','road',0,'owned',1798162191243,1798162191243);
INSERT INTO instagib_items VALUES('GZ8-i1Fw0jSI','old_mid','rail.plasma',1,'[]','{}','road',0,'owned',1798162191243,1798162191243);
INSERT INTO instagib_items VALUES('B1HbRtfbjkQt','old_mid','emote.wave',1,'[]','{}','road',0,'owned',1798162191243,1798162191243);
INSERT INTO instagib_items VALUES('08fqwP3aAXDf','old_mid','nova',1,'[]','{}','road',0,'owned',1798162191243,1798162191243);
INSERT INTO instagib_items VALUES('QK90AZXMwUTf','old_mid','name.gold',1,'[]','{}','road',0,'owned',1798162191246,1798162191246);
INSERT INTO instagib_items VALUES('nZqzeXUErT30','old_mid','gun.crimson',1,'[]','{}','road',0,'owned',1798162191250,1798162191250);
INSERT INTO instagib_items VALUES('4w9yWSuEnZtw','old_mid','spawn.ring',1,'[]','{}','road',0,'owned',1798162191260,1798162191260);
INSERT INTO instagib_items VALUES('p6Dn1AzRidZ7','old_mid','hat.graduation',1,'[]','{}','road',0,'owned',1798162191265,1798162191265);
INSERT INTO instagib_items VALUES('wvyH6WX-wTZC','old_mid','starburst',1,'[]','{}','road',0,'owned',1798162191267,1798162191267);
INSERT INTO instagib_items VALUES('o7iVwIojDbSu','old_vet','hat.baseball',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('wOTcDIhmLKkv','old_vet','emote.salute',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('Q1_xHI_vm8MP','old_vet','rail.plasma',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('Ffivmh-Cgx4-','old_vet','emote.wave',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('c7V0TcXts74L','old_vet','nova',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('gCArZbchte0I','old_vet','name.gold',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('5idQ6KLrY2gE','old_vet','gun.crimson',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('1_3kr3ernopx','old_vet','spawn.ring',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('2s7YH6pUAsF3','old_vet','hat.graduation',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('r94QvwJwmK4R','old_vet','starburst',2,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('uQLwFf_CEtBB','old_vet','rail.toxic',1,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('rVE5MsFaWviT','old_vet','emote.spin',1,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('BdJ60OJteUZM','old_vet','gun.toxic',1,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('kfxejDq1Npmi','old_vet','name.crimson',1,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('_Nk47dEun1wr','old_vet','hat.propeller',1,'[]','{}','road',0,'owned',1798162191268,1798162191268);
INSERT INTO instagib_items VALUES('sJnxWdBxwPxm','old_vet','confetti',1,'[]','{}','road',0,'owned',1798162191270,1798162191270);
INSERT INTO instagib_items VALUES('vCF5xY9iJVKF','old_vet','emote.beckon',1,'[]','{}','road',0,'owned',1798162191271,1798162191271);
INSERT INTO instagib_items VALUES('Rx7ul1i7tzNL','old_vet','gun.arctic',1,'[]','{}','road',0,'owned',1798162191275,1798162191275);
INSERT INTO instagib_items VALUES('bkWdvKOthHqx','old_vet','gibstorm',1,'[]','{}','road',0,'owned',1798162191278,1798162191278);
INSERT INTO instagib_items VALUES('aHUB7IgUAO9W','old_vet','rail.void',1,'[]','{}','road',0,'owned',1798162191281,1798162191281);
INSERT INTO instagib_items VALUES('OoaGfnTDbZhg','old_vet','rail.spectrum',1,'[]','{}','road',0,'owned',1798162191289,1798162191289);
INSERT INTO instagib_items VALUES('Np1asZn_poK0','old_max','hat.baseball',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('2s0nlnOuNU1L','old_max','emote.salute',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('Vgo_m3xoYFcY','old_max','rail.plasma',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('P0ZDVn6Qje3k','old_max','emote.wave',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('5gzmHbkFDaKw','old_max','nova',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('2w1ZOhj6X34z','old_max','name.gold',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('lr38JFpiiSt4','old_max','gun.crimson',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('iXkNF0-RLGZ3','old_max','spawn.ring',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('fNr-q4eJrAA2','old_max','hat.graduation',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('WzXQRHwmqGqu','old_max','starburst',3,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('Ki691Z27_SgP','old_max','rail.toxic',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('UOIbZyJ88zhG','old_max','emote.spin',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('KrnOYwuXwgwg','old_max','gun.toxic',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('5dM6wT-i_OzB','old_max','name.crimson',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('hnBlo_RFc6Yk','old_max','hat.propeller',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('XXUSYG5_YlXz','old_max','confetti',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('7fLgNklM5cB3','old_max','emote.beckon',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('PzIdeL9nHrNl','old_max','gun.arctic',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('GGJFXiNsuZAx','old_max','gibstorm',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('BCAen9WeVei9','old_max','rail.void',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('7OP8f37ft0Nx','old_max','rail.spectrum',2,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('Ujssr44dXtPU','old_max','emote.flourish',1,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('C2mA2z1pB1rO','old_max','name.white',1,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('auHo_ZUpz4M8','old_max','derez',1,'[]','{}','road',0,'owned',1798162191292,1798162191292);
INSERT INTO instagib_items VALUES('TwpU0Qw_g22S','old_max','gun.glitch',1,'[]','{}','road',0,'owned',1798162191293,1798162191293);
INSERT INTO instagib_items VALUES('vcnui_mLP8AN','old_staff','hat.sovereign',1,'["admin"]','{}','admin',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('uZ02vcsqcI4i','old_staff','back.sovereign',1,'["admin"]','{}','admin',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('w0WF-4JUZ-Y0','old_staff','face.sovereign',1,'["admin"]','{}','admin',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('TALYkeV0rVWs','old_staff','rail.admin',1,'["admin"]','{}','admin',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('KboppoOoVNFe','old_staff','gun.admin',1,'["admin"]','{}','admin',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('tMAmG9ue5Orh','old_staff','hat.baseball',4,'[]','{}','road',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('D5P40uOxrktz','old_staff','emote.salute',4,'[]','{}','road',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('zbHbAZj-69ds','old_staff','rail.plasma',4,'[]','{}','road',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('1RyEhR4IdNCi','old_staff','emote.wave',4,'[]','{}','road',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('0M4Dw78V3SUy','old_staff','nova',4,'[]','{}','road',0,'owned',1798162191300,1798162191300);
INSERT INTO instagib_items VALUES('DYwsLOl_Mfci','old_max','hat.cap',1,'["unusual"]','{"effect":"fx.embers"}','trade',1,'owned',1798162191308,1798184290840);
INSERT INTO instagib_items VALUES('dxym93ekQdzr','old_vet','hat.beanie',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191308,1798162191308);
INSERT INTO instagib_items VALUES('UOdzBRMojXLQ','old_vet','hat.bandana',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'listed',1798162191308,1798184290847);
INSERT INTO instagib_items VALUES('JsoiqhXydSNb','old_vet','hat.party',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191308,1798162191308);
INSERT INTO instagib_items VALUES('s1YnehSijtjR','old_vet','hat.baseball',5,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191308,1798162191308);
INSERT INTO instagib_items VALUES('NUue4w7xgerD','old_vet','hat.hardhat',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191308,1798162191308);
INSERT INTO instagib_items VALUES('At1y9qUf9Lxp','old_vet','hat.headphones',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191308,1798162191308);
INSERT INTO instagib_items VALUES('gFI9NUBL0HFn','old_vet','hat.beret',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('0dKh6F4ESaXS','old_vet','hat.cone',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('lKbhz05yP2eM','old_vet','hat.chef',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('W0iGTcxhSrcM','old_vet','hat.graduation',4,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('UE6uL8d0m_qI','old_vet','hat.tophat',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('e4WXUXDovpRo','old_vet','hat.cowboy',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('reBAY9m37q2o','old_vet','hat.fedora',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191309,1798162191309);
INSERT INTO instagib_items VALUES('6bSsM_xmDFFf','old_vet','hat.catears',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('h5LK0zfpXfVq','old_vet','hat.propeller',3,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('swTXvGVfEZFM','old_vet','hat.wizard',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('31V1nI2AkstC','old_vet','hat.viking',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('ZmtuG1QMRdtR','old_vet','hat.pirate',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('7pp4sbmlpwGS','old_vet','hat.devil',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191310,1798162191310);
INSERT INTO instagib_items VALUES('PIjO1Yr3A4MW','old_vet','hat.samurai',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191311,1798162191311);
INSERT INTO instagib_items VALUES('WFu_8J7t6hU3','old_vet','hat.knight',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191311,1798162191311);
INSERT INTO instagib_items VALUES('9CQLVQtiNTCi','old_vet','hat.jester',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191311,1798162191311);
INSERT INTO instagib_items VALUES('2N0fBNMvZs89','old_vet','hat.crown',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'listed',1798162191311,1798162191426);
INSERT INTO instagib_items VALUES('P7aJB8kNQFga','old_vet','hat.halo.relic',1,'["unusual"]','{"effect":"fx.embers"}','case',1,'owned',1798162191311,1798162191311);
INSERT INTO instagib_items VALUES('thWkc-7uDgX2','old_vet','face.aviators',1,'[]','{}','case',1,'owned',1798162191312,1798162191312);
INSERT INTO instagib_items VALUES('2jcAYHDhnvbV','old_vet','face.moustache',1,'[]','{}','case',1,'owned',1798162191313,1798162191313);
INSERT INTO instagib_items VALUES('T6ahseRSwOKg','old_vet','face.shades',1,'[]','{}','case',1,'owned',1798162191313,1798162191313);
INSERT INTO instagib_items VALUES('OTAVR7zxM5mR','old_vet','face.goggles',1,'[]','{}','case',1,'owned',1798162191313,1798162191313);
INSERT INTO instagib_items VALUES('mjJDIH7UCBev','old_vet','face.bandit',1,'[]','{}','case',1,'owned',1798162191314,1798162191314);
INSERT INTO instagib_items VALUES('SUMyrRi4biB6','old_vet','face.monocle',1,'[]','{}','case',1,'owned',1798162191315,1798162191315);
INSERT INTO instagib_items VALUES('n18id97I89Va','old_vet','face.gasmask',1,'[]','{}','case',1,'owned',1798162191316,1798162191316);
INSERT INTO instagib_items VALUES('uVw_3yJLf2-Z','old_vet','face.hockey',1,'[]','{}','case',1,'owned',1798162191316,1798162191316);
INSERT INTO instagib_items VALUES('WXGy82ntMvuu','old_vet','face.cyber',1,'[]','{}','case',1,'owned',1798162191316,1798162191316);
INSERT INTO instagib_items VALUES('ZhDkMhptjiOc','old_vet','face.skull',1,'[]','{}','case',1,'owned',1798162191317,1798162191317);
INSERT INTO instagib_items VALUES('3Ii9fppdX3_T','old_vet','back.pack',1,'[]','{}','case',1,'owned',1798162191318,1798162191318);
INSERT INTO instagib_items VALUES('MLf-kDimCfY0','old_vet','back.quiver',1,'[]','{}','case',1,'owned',1798162191318,1798162191318);
INSERT INTO instagib_items VALUES('QawAGVCeQ9Qz','old_vet','back.radio',1,'[]','{}','case',1,'owned',1798162191319,1798162191319);
INSERT INTO instagib_items VALUES('XBmusN4nlemg','old_vet','back.cape.crimson',1,'[]','{}','case',1,'owned',1798162191319,1798162191319);
INSERT INTO instagib_items VALUES('EMz2elqM9Mds','old_vet','back.jetpack',1,'[]','{}','case',1,'owned',1798162191320,1798162191320);
INSERT INTO instagib_items VALUES('XrDJqpZYNvBG','old_vet','back.katana',1,'[]','{}','case',1,'owned',1798162191324,1798162191324);
INSERT INTO instagib_items VALUES('UGXFkzc8rs8O','old_vet','back.shield',1,'[]','{}','case',1,'owned',1798162191324,1798162191324);
INSERT INTO instagib_items VALUES('CwSY3KNSFEg8','old_vet','back.wings.bat',1,'[]','{}','case',1,'owned',1798162191325,1798162191325);
INSERT INTO instagib_items VALUES('EilAwrFsyk4A','old_vet','back.guitar',1,'[]','{}','case',1,'owned',1798162191325,1798162191325);
INSERT INTO instagib_items VALUES('F-2L7GqO4ZhM','old_vet','back.cape.royal',1,'[]','{}','case',1,'owned',1798162191326,1798162191326);
INSERT INTO instagib_items VALUES('dY0ar4OIe1M9','old_vet','back.wings.angel',1,'[]','{}','case',1,'owned',1798162191327,1798162191327);
INSERT INTO instagib_items VALUES('27ePBVzp3pMp','old_vet','back.wings.energy',1,'[]','{}','case',1,'owned',1798162191327,1798162191327);
INSERT INTO instagib_items VALUES('zUFkL0iDygJl','old_vet','dye.signal',1,'[]','{}','case',1,'owned',1798162191328,1798162191328);
INSERT INTO instagib_items VALUES('ew_oylIvOI5k','old_vet','dye.tangerine',1,'[]','{}','case',1,'owned',1798162191328,1798162191328);
INSERT INTO instagib_items VALUES('zIWlyuRk0oY4','old_vet','dye.canary',1,'[]','{}','case',1,'owned',1798162191328,1798162191328);
INSERT INTO instagib_items VALUES('xtubS-EN87Bm','old_vet','dye.lime',1,'[]','{}','case',1,'owned',1798162191328,1798162191328);
INSERT INTO instagib_items VALUES('DRmDpuD0mTCv','old_vet','dye.teal',1,'[]','{}','case',1,'owned',1798162191329,1798162191329);
INSERT INTO instagib_items VALUES('vB4OOErIOb8D','old_vet','dye.sky',1,'[]','{}','case',1,'owned',1798162191329,1798162191329);
INSERT INTO instagib_items VALUES('iyuW8jxANi_G','old_vet','dye.grape',1,'[]','{}','case',1,'owned',1798162191329,1798162191329);
INSERT INTO instagib_items VALUES('T6nWlc4YwDG9','old_vet','dye.bubblegum',1,'[]','{}','case',1,'owned',1798162191329,1798162191329);
INSERT INTO instagib_items VALUES('wlFQONET5SY2','old_vet','dye.bone',1,'[]','{}','case',1,'owned',1798162191329,1798162191329);
INSERT INTO instagib_items VALUES('t8CBggfhLNlO','old_vet','dye.slate',1,'[]','{}','case',1,'owned',1798162191330,1798162191330);
INSERT INTO instagib_items VALUES('Y5Xv5xOlPMv5','old_vet','dye.sand',1,'[]','{}','case',1,'owned',1798162191330,1798162191330);
INSERT INTO instagib_items VALUES('QHXPmyDUGJOi','old_vet','dye.mint',1,'[]','{}','case',1,'owned',1798162191331,1798162191331);
INSERT INTO instagib_items VALUES('pnDDQ92_eo4W','old_vet','dye.lavender',1,'[]','{}','case',1,'owned',1798162191331,1798162191331);
INSERT INTO instagib_items VALUES('25WrLe3t2cOr','old_vet','dye.rosegold',1,'[]','{}','case',1,'owned',1798162191331,1798162191331);
INSERT INTO instagib_items VALUES('Gkcja8n-0Igm','old_vet','dye.copper',1,'[]','{}','case',1,'owned',1798162191332,1798162191332);
INSERT INTO instagib_items VALUES('mCqzXQlMp9zX','old_vet','dye.cobaltmetal',1,'[]','{}','case',1,'owned',1798162191333,1798162191333);
INSERT INTO instagib_items VALUES('aDTdtpZnb9JG','old_vet','dye.sunset',1,'[]','{}','case',1,'owned',1798162191333,1798162191333);
INSERT INTO instagib_items VALUES('Lsq8abGbJCbY','old_vet','dye.deepsea',1,'[]','{}','case',1,'owned',1798162191334,1798162191334);
INSERT INTO instagib_items VALUES('IExJ7NaFpQQg','old_vet','dye.toxic',1,'[]','{}','case',1,'owned',1798162191334,1798162191334);
INSERT INTO instagib_items VALUES('7GTybbOxdWTR','old_vet','dye.frostbite',1,'[]','{}','case',1,'owned',1798162191335,1798162191335);
INSERT INTO instagib_items VALUES('AxbyKtnZAUnP','old_vet','dye.dusk',1,'[]','{}','case',1,'owned',1798162191335,1798162191335);
INSERT INTO instagib_items VALUES('AnKV2sPwFKoM','old_vet','dye.hazard',1,'[]','{}','case',1,'owned',1798162191335,1798162191335);
INSERT INTO instagib_items VALUES('6j9Mazb5HXr-','old_vet','dye.candy',1,'[]','{}','case',1,'owned',1798162191336,1798162191336);
INSERT INTO instagib_items VALUES('EMUxIAT0b56I','old_vet','dye.chrome',1,'[]','{}','case',1,'owned',1798162191337,1798162191337);
INSERT INTO instagib_items VALUES('vWxOiarbPMxE','old_vet','dye.gold',1,'[]','{}','case',1,'owned',1798162191337,1798162191337);
INSERT INTO instagib_items VALUES('hbASk_CRBt-K','old_vet','dye.pearl',1,'[]','{}','case',1,'owned',1798162191337,1798162191337);
INSERT INTO instagib_items VALUES('3nKblra8AVai','old_vet','dye.neontiger',1,'[]','{}','case',1,'owned',1798162191338,1798162191338);
INSERT INTO instagib_items VALUES('toGkbJLlaDHb','old_vet','dye.chroma',1,'[]','{}','case',1,'owned',1798162191338,1798162191338);
INSERT INTO instagib_items VALUES('vnd4qTy-tJ-1','old_vet','dye.hologram',1,'[]','{}','case',1,'owned',1798162191338,1798162191338);
INSERT INTO instagib_items VALUES('nI-H1pd5VAua','old_vet','dye.aurora',1,'[]','{}','case',1,'owned',1798162191338,1798162191338);
INSERT INTO instagib_items VALUES('vkIpDVobGcaa','old_vet','dye.circuit',1,'[]','{}','case',1,'owned',1798162191338,1798162191338);
INSERT INTO instagib_items VALUES('0BawK15AxzyG','old_vet','dye.magma',1,'[]','{}','case',1,'owned',1798162191339,1798162191339);
INSERT INTO instagib_items VALUES('NNBRmFeFgADh','old_vet','dye.spectre',1,'[]','{}','case',1,'owned',1798162191339,1798162191339);
INSERT INTO instagib_items VALUES('Ee46Hcy-hIbj','old_vet','dye.void',1,'[]','{}','case',1,'owned',1798162191339,1798162191339);
INSERT INTO instagib_items VALUES('U0TfpfxTLhn3','old_vet','dye.nebula',1,'[]','{}','case',1,'owned',1798162191339,1798162191339);
INSERT INTO instagib_items VALUES('TTPvJpgMmM-_','old_vet','gun.crimson',4,'[]','{}','case',1,'owned',1798162191340,1798162191340);
INSERT INTO instagib_items VALUES('WytOs31ttciZ','old_vet','gun.toxic',3,'[]','{}','case',1,'owned',1798162191340,1798162191340);
INSERT INTO instagib_items VALUES('BkhlturTml0H','old_vet','gun.carbon',1,'[]','{}','case',1,'owned',1798162191340,1798162191340);
INSERT INTO instagib_items VALUES('xBUJ9GUJJKHx','old_vet','gun.gold',1,'[]','{}','case',1,'owned',1798162191340,1798162191340);
INSERT INTO instagib_items VALUES('oB6wJIDApCYT','old_vet','gun.void',1,'[]','{}','case',1,'owned',1798162191341,1798162191341);
INSERT INTO instagib_items VALUES('y_Ojq-MBHpuw','old_vet','gun.arctic',3,'[]','{}','case',1,'owned',1798162191341,1798162191341);
INSERT INTO instagib_items VALUES('xbUSut0Y3O6F','old_vet','gun.hazard',1,'[]','{}','case',1,'owned',1798162191342,1798162191342);
INSERT INTO instagib_items VALUES('zQqQRMC_vh6x','old_vet','gun.ratz',1,'[]','{}','case',1,'owned',1798162191342,1798162191342);
INSERT INTO instagib_items VALUES('5iZaHUKEgeyz','old_vet','gun.glitch',2,'[]','{}','case',1,'owned',1798162191342,1798162191342);
INSERT INTO instagib_items VALUES('B2M2fmWOzhHh','old_vet','gun.plasma',1,'[]','{}','case',1,'owned',1798162191343,1798162191343);
INSERT INTO instagib_items VALUES('um56ktAtKoRC','old_vet','gun.spectrum',1,'[]','{}','case',1,'owned',1798162191343,1798162191343);
INSERT INTO instagib_items VALUES('0mhyoxGrGEzH','old_vet','gun.olive',1,'[]','{}','case',1,'owned',1798162191343,1798162191343);
INSERT INTO instagib_items VALUES('ANUiy2e3Yum1','old_vet','gun.desert',1,'[]','{}','case',1,'owned',1798162191344,1798162191344);
INSERT INTO instagib_items VALUES('CqCuvKd8918p','old_vet','gun.urban',1,'[]','{}','case',1,'owned',1798162191344,1798162191344);
INSERT INTO instagib_items VALUES('D8FoT1fJ8zi4','old_vet','gun.dragon',1,'[]','{}','case',1,'owned',1798162191344,1798162191344);
INSERT INTO instagib_items VALUES('7Fe7EqOd075E','old_vet','gun.tesla',1,'[]','{}','case',1,'owned',1798162191345,1798162191345);
INSERT INTO instagib_items VALUES('8ZrPBbMRNYr_','old_vet','gun.reaper',1,'[]','{}','case',1,'owned',1798162191345,1798162191345);
INSERT INTO instagib_items VALUES('L3d_WRPyoo9M','old_vet','gun.seraph',1,'[]','{}','case',1,'owned',1798162191345,1798162191345);
INSERT INTO instagib_items VALUES('RUcuZiOOOt_p','old_vet','gun.oblivion',1,'[]','{}','case',1,'owned',1798162191345,1798162191345);
INSERT INTO instagib_items VALUES('OLyp_YWi2CDn','old_vet','gun.celestial',1,'[]','{}','case',1,'owned',1798162191345,1798162191345);
INSERT INTO instagib_items VALUES('QjrAovCU6Wy7','old_vet','rail.plasma',5,'[]','{}','case',1,'owned',1798162191346,1798162191346);
INSERT INTO instagib_items VALUES('AFVP5Y2gk-sS','old_vet','rail.toxic',3,'[]','{}','case',1,'owned',1798162191346,1798162191346);
INSERT INTO instagib_items VALUES('_5NgHo9Q1iqd','old_vet','rail.ember',1,'[]','{}','case',1,'owned',1798162191346,1798162191346);
INSERT INTO instagib_items VALUES('BcNL4H7X82Cz','old_vet','rail.gold',1,'[]','{}','case',1,'owned',1798162191346,1798162191346);
INSERT INTO instagib_items VALUES('fBCWNGRLDqNJ','old_vet','rail.white',1,'[]','{}','case',1,'owned',1798162191347,1798162191347);
INSERT INTO instagib_items VALUES('J6_kyOUj7Aqx','old_vet','rail.crimson',1,'[]','{}','case',1,'owned',1798162191347,1798162191347);
INSERT INTO instagib_items VALUES('KRCg6XuhW-kF','old_vet','rail.ratz',1,'[]','{}','case',1,'owned',1798162191347,1798162191347);
INSERT INTO instagib_items VALUES('ogRfZ85ufgQC','old_vet','rail.void',3,'[]','{}','case',1,'owned',1798162191347,1798162191347);
INSERT INTO instagib_items VALUES('W7wc-aJt6_fy','old_vet','rail.spectrum',3,'[]','{}','case',1,'owned',1798162191348,1798162191348);
INSERT INTO instagib_items VALUES('iMkqphYp53Lk','old_vet','nova',5,'[]','{}','case',1,'owned',1798162191348,1798162191348);
INSERT INTO instagib_items VALUES('j6tIs_cNmJVg','old_vet','starburst',4,'[]','{}','case',1,'owned',1798162191348,1798162191348);
INSERT INTO instagib_items VALUES('gu4RKg-xHq1V','old_vet','voxel',1,'[]','{}','case',1,'owned',1798162191348,1798162191348);
INSERT INTO instagib_items VALUES('kLwyvbbj1iOM','old_vet','ember',1,'[]','{}','case',1,'owned',1798162191349,1798162191349);
INSERT INTO instagib_items VALUES('BC2gomiBhE2y','old_vet','gibstorm',3,'[]','{}','case',1,'owned',1798162191349,1798162191349);
INSERT INTO instagib_items VALUES('v4FodmgQUFu9','old_vet','singularity',1,'[]','{}','case',1,'owned',1798162191349,1798162191349);
INSERT INTO instagib_items VALUES('jNMlIHZfMZn0','old_vet','shatter',1,'[]','{}','case',1,'owned',1798162191349,1798162191349);
INSERT INTO instagib_items VALUES('XUvBKmSu9yC-','old_vet','confetti',3,'[]','{}','case',1,'owned',1798162191350,1798162191350);
INSERT INTO instagib_items VALUES('b4VTsbz3_2Dp','old_vet','derez',2,'[]','{}','case',1,'owned',1798162191350,1798162191350);
INSERT INTO instagib_items VALUES('CvvxBxlUqRnC','old_vet','vaporize',1,'[]','{}','case',1,'owned',1798162191350,1798162191350);
INSERT INTO instagib_items VALUES('L_poHfEWJJME','old_vet','overload',1,'[]','{}','case',1,'owned',1798162191350,1798162191350);
INSERT INTO instagib_items VALUES('9KEnQyXnr811','old_vet','prism',1,'[]','{}','case',1,'owned',1798162191351,1798162191351);
INSERT INTO instagib_items VALUES('Qt0HH_vifGqd','old_vet','spawn.ring',4,'[]','{}','case',1,'owned',1798162191351,1798162191351);
INSERT INTO instagib_items VALUES('iyQP9T-XYbFy','old_vet','spawn.ember',1,'[]','{}','case',1,'owned',1798162191352,1798162191352);
INSERT INTO instagib_items VALUES('ijNfRxK2qX5c','old_vet','spawn.rift',1,'[]','{}','case',1,'owned',1798162191352,1798162191352);
INSERT INTO instagib_items VALUES('zlO6O1rq4tqb','old_vet','emote.wave',5,'[]','{}','case',1,'owned',1798162191352,1798162191352);
INSERT INTO instagib_items VALUES('-XoWA_HQx-6x','old_vet','emote.flex',1,'[]','{}','case',1,'owned',1798162191352,1798162191352);
INSERT INTO instagib_items VALUES('UoqlaWlrITLY','old_vet','emote.spin',3,'[]','{}','case',1,'owned',1798162191353,1798162191353);
INSERT INTO instagib_items VALUES('GXzdAskxtfDf','old_vet','emote.dance',1,'[]','{}','case',1,'owned',1798162191353,1798162191353);
INSERT INTO instagib_items VALUES('kxJslksJ4YdO','old_vet','emote.salute',5,'[]','{}','case',1,'owned',1798162191353,1798162191353);
INSERT INTO instagib_items VALUES('M6S9LnMCl6KJ','old_vet','emote.beckon',3,'[]','{}','case',1,'owned',1798162191354,1798162191354);
INSERT INTO instagib_items VALUES('YSUKzgX9eTMA','old_vet','emote.slowclap',1,'[]','{}','case',1,'owned',1798162191354,1798162191354);
INSERT INTO instagib_items VALUES('M3UUKwyOl7cm','old_vet','emote.flourish',2,'[]','{}','case',1,'owned',1798162191354,1798162191354);
INSERT INTO instagib_items VALUES('nTJZrMbTvXzT','old_vet','emote.laugh',1,'[]','{}','case',1,'owned',1798162191355,1798162191355);
INSERT INTO instagib_items VALUES('zq9BPscL4fcX','old_vet','emote.headbang',1,'[]','{}','case',1,'owned',1798162191355,1798162191355);
INSERT INTO instagib_items VALUES('lG2e6g3mNenX','old_vet','emote.kneel',1,'[]','{}','case',1,'owned',1798162191355,1798162191355);
INSERT INTO instagib_items VALUES('H-N0wlvwDgAO','old_vet','emote.robot',1,'[]','{}','case',1,'owned',1798162191355,1798162191355);
INSERT INTO instagib_items VALUES('HCQvtqWZBwA2','old_vet','emote.airguitar',1,'[]','{}','case',1,'owned',1798162191356,1798162191356);
INSERT INTO instagib_items VALUES('BW-Hs4Vg_RAw','old_vet','emote.railspin',1,'[]','{}','case',1,'owned',1798162191356,1798162191356);
INSERT INTO instagib_items VALUES('4stQKXllZnJV','old_vet','emote.facepalm',1,'[]','{}','case',1,'owned',1798162191356,1798162191356);
INSERT INTO instagib_items VALUES('5qygFZRv-Ctf','old_vet','emote.pushups',1,'[]','{}','case',1,'owned',1798162191356,1798162191356);
INSERT INTO instagib_items VALUES('-ck63geI2BC_','old_vet','emote.crab',1,'[]','{}','case',1,'owned',1798162191357,1798162191357);
INSERT INTO instagib_items VALUES('usqMLrBiPe0e','old_vet','emote.gg',1,'[]','{}','case',1,'owned',1798162191357,1798162191357);
INSERT INTO instagib_items VALUES('S71RFOCJTDLY','old_vet','emote.teatime',1,'[]','{}','case',1,'owned',1798162191358,1798162191358);
INSERT INTO instagib_items VALUES('_dHcsUd6sh0c','old_vet','emote.tpose',1,'[]','{}','case',1,'owned',1798162191358,1798162191358);
INSERT INTO instagib_items VALUES('oVTpQi2abSSu','old_vet','emote.micdrop',1,'[]','{}','case',1,'owned',1798162191358,1798162191358);
INSERT INTO instagib_items VALUES('2RTIJ0nENmSb','old_vet','emote.takethel',1,'[]','{}','case',1,'owned',1798162191359,1798162191359);
INSERT INTO instagib_items VALUES('kYcdge3jpTce','old_vet','name.gold',4,'[]','{}','case',1,'owned',1798162191360,1798162191360);
INSERT INTO instagib_items VALUES('gd22Z0oq0CPJ','old_vet','name.crimson',3,'[]','{}','case',1,'owned',1798162191360,1798162191360);
INSERT INTO instagib_items VALUES('iXmody2ZPCHN','old_vet','name.toxic',1,'[]','{}','case',1,'owned',1798162191360,1798162191360);
INSERT INTO instagib_items VALUES('7jcmeXqUG4TX','old_vet','name.violet',1,'[]','{}','case',1,'owned',1798162191360,1798162191360);
INSERT INTO instagib_items VALUES('o2vrBQrkWt-0','old_vet','name.white',2,'[]','{}','case',1,'owned',1798162191364,1798162191364);
INSERT INTO instagib_items VALUES('JJ87x6ydxEwe','old_vet','hat.cap',2,'[]','{}','trade',1,'owned',1798162191365,1798184290840);
INSERT INTO instagib_items VALUES('xnJsgeL0o-4Q','old_max','hat.beanie',2,'[]','{}','case',1,'owned',1798162191366,1798162191366);
INSERT INTO instagib_items VALUES('gwZxUuE0rAZE','old_max','hat.bandana',2,'[]','{}','case',1,'listed',1798162191366,1798184290857);
INSERT INTO instagib_items VALUES('wWkmzPN7ODiD','old_max','hat.party',2,'[]','{}','case',1,'owned',1798162191366,1798162191366);
INSERT INTO instagib_items VALUES('XFNaZapZOSAK','old_max','hat.baseball',6,'[]','{}','case',1,'owned',1798162191366,1798162191366);
INSERT INTO instagib_items VALUES('0eWsiJWVMoYu','old_max','hat.hardhat',2,'[]','{}','case',1,'owned',1798162191367,1798162191367);
INSERT INTO instagib_items VALUES('3T5AUuGcZbYI','old_max','hat.headphones',2,'[]','{}','case',1,'owned',1798162191368,1798162191368);
INSERT INTO instagib_items VALUES('gnBCkA9TCWCt','old_max','hat.beret',2,'[]','{}','case',1,'owned',1798162191368,1798162191368);
INSERT INTO instagib_items VALUES('aBwJcskBVWK9','old_max','hat.cone',2,'[]','{}','case',1,'owned',1798162191368,1798162191368);
INSERT INTO instagib_items VALUES('88_OkOX0cE4D','old_max','hat.chef',2,'[]','{}','case',1,'owned',1798162191369,1798162191369);
INSERT INTO instagib_items VALUES('uNW0SPyOLvHa','old_max','hat.graduation',5,'[]','{}','case',1,'owned',1798162191369,1798162191369);
INSERT INTO instagib_items VALUES('vC2lErYkmmGf','old_max','hat.tophat',2,'[]','{}','case',1,'owned',1798162191370,1798162191370);
INSERT INTO instagib_items VALUES('DhBYh9EVtFk-','old_max','hat.cowboy',2,'[]','{}','case',1,'owned',1798162191370,1798162191370);
INSERT INTO instagib_items VALUES('YDl--nCW3fm0','old_max','hat.fedora',2,'[]','{}','case',1,'owned',1798162191370,1798162191370);
INSERT INTO instagib_items VALUES('wC9XvjGtVVmE','old_max','hat.catears',2,'[]','{}','case',1,'owned',1798162191371,1798162191371);
INSERT INTO instagib_items VALUES('ic0rDUhsUPMg','old_max','hat.propeller',4,'[]','{}','case',1,'owned',1798162191371,1798162191371);
INSERT INTO instagib_items VALUES('q-aPRIHJJvgt','old_max','hat.wizard',2,'[]','{}','case',1,'owned',1798162191372,1798162191372);
INSERT INTO instagib_items VALUES('j17XEmTC-1MT','old_max','hat.viking',2,'[]','{}','case',1,'owned',1798162191375,1798162191375);
INSERT INTO instagib_items VALUES('vz_8ykidJCNz','old_max','hat.pirate',2,'[]','{}','case',1,'owned',1798162191376,1798162191376);
INSERT INTO instagib_items VALUES('kQGsI4yJ9O9v','old_max','hat.devil',2,'[]','{}','case',1,'owned',1798162191377,1798162191377);
INSERT INTO instagib_items VALUES('_gNIoHJAvXAC','old_vet','hat.samurai',2,'[]','{}','market',1,'owned',1798162191378,1798184290819);
INSERT INTO instagib_items VALUES('jrTgqHEYPr49','old_max','hat.knight',2,'[]','{}','case',1,'owned',1798162191378,1798162191378);
INSERT INTO instagib_items VALUES('vOG9LBcxhecx','old_max','hat.jester',2,'[]','{}','case',1,'owned',1798162191379,1798162191379);
INSERT INTO instagib_items VALUES('gaJ0OAJXDzX6','old_max','hat.crown',2,'[]','{}','case',1,'owned',1798162191379,1798162191379);
INSERT INTO instagib_items VALUES('SFcyQXjTDTd_','old_max','hat.halo.relic',2,'[]','{}','case',1,'owned',1798162191381,1798162191381);
INSERT INTO instagib_items VALUES('ZZ5eSi_4jI2N','old_mid','hat.hardhat',3,'[]','{}','case',1,'owned',1790856000000,1790856000000);
INSERT INTO instagib_items VALUES('c-aAis825-gA','old_mid','hat.headphones',3,'[]','{}','case',1,'owned',1790856000000,1790856000000);
INSERT INTO instagib_items VALUES('1N8Y7zf6CVYb','old_mid','hat.beret',3,'[]','{}','case',1,'owned',1790856000000,1790856000000);
INSERT INTO instagib_items VALUES('_l1xX-shtmkZ','old_mid','hat.cone',3,'[]','{}','case',1,'owned',1790856000000,1790856000000);
INSERT INTO instagib_items VALUES('oQBeLWzdI5kO','old_mid','hat.chef',3,'[]','{}','case',1,'owned',1790856000000,1790856000000);
INSERT INTO instagib_items VALUES('PBxZk8_-ASvj','old_mid','hat.graduation',6,'[]','{}','case',1,'owned',1790856000000,1790856000000);
CREATE TABLE instagib_item_events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  uid     TEXT NOT NULL,
  ts      INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  from_id TEXT NOT NULL DEFAULT '',
  to_id   TEXT NOT NULL DEFAULT '',
  meta    TEXT NOT NULL DEFAULT ''
);
INSERT INTO instagib_item_events VALUES(1,'ZCSbEy3jqh8b',1798162191242,'mint','','old_mid','{"origin":"road","level":2}');
INSERT INTO instagib_item_events VALUES(2,'nQO7sfY1phMr',1798162191243,'mint','','old_mid','{"origin":"road","level":4}');
INSERT INTO instagib_item_events VALUES(3,'GZ8-i1Fw0jSI',1798162191243,'mint','','old_mid','{"origin":"road","level":5}');
INSERT INTO instagib_item_events VALUES(4,'B1HbRtfbjkQt',1798162191243,'mint','','old_mid','{"origin":"road","level":7}');
INSERT INTO instagib_item_events VALUES(5,'08fqwP3aAXDf',1798162191243,'mint','','old_mid','{"origin":"road","level":9}');
INSERT INTO instagib_item_events VALUES(6,'QK90AZXMwUTf',1798162191246,'mint','','old_mid','{"origin":"road","level":13}');
INSERT INTO instagib_item_events VALUES(7,'nZqzeXUErT30',1798162191250,'mint','','old_mid','{"origin":"road","level":15}');
INSERT INTO instagib_item_events VALUES(8,'4w9yWSuEnZtw',1798162191260,'mint','','old_mid','{"origin":"road","level":17}');
INSERT INTO instagib_item_events VALUES(9,'p6Dn1AzRidZ7',1798162191265,'mint','','old_mid','{"origin":"road","level":19}');
INSERT INTO instagib_item_events VALUES(10,'wvyH6WX-wTZC',1798162191267,'mint','','old_mid','{"origin":"road","level":21}');
INSERT INTO instagib_item_events VALUES(11,'o7iVwIojDbSu',1798162191268,'mint','','old_vet','{"origin":"road","level":2}');
INSERT INTO instagib_item_events VALUES(12,'wOTcDIhmLKkv',1798162191268,'mint','','old_vet','{"origin":"road","level":4}');
INSERT INTO instagib_item_events VALUES(13,'Q1_xHI_vm8MP',1798162191268,'mint','','old_vet','{"origin":"road","level":5}');
INSERT INTO instagib_item_events VALUES(14,'Ffivmh-Cgx4-',1798162191268,'mint','','old_vet','{"origin":"road","level":7}');
INSERT INTO instagib_item_events VALUES(15,'c7V0TcXts74L',1798162191268,'mint','','old_vet','{"origin":"road","level":9}');
INSERT INTO instagib_item_events VALUES(16,'gCArZbchte0I',1798162191268,'mint','','old_vet','{"origin":"road","level":13}');
INSERT INTO instagib_item_events VALUES(17,'5idQ6KLrY2gE',1798162191268,'mint','','old_vet','{"origin":"road","level":15}');
INSERT INTO instagib_item_events VALUES(18,'1_3kr3ernopx',1798162191268,'mint','','old_vet','{"origin":"road","level":17}');
INSERT INTO instagib_item_events VALUES(19,'2s7YH6pUAsF3',1798162191268,'mint','','old_vet','{"origin":"road","level":19}');
INSERT INTO instagib_item_events VALUES(20,'r94QvwJwmK4R',1798162191268,'mint','','old_vet','{"origin":"road","level":21}');
INSERT INTO instagib_item_events VALUES(21,'uQLwFf_CEtBB',1798162191268,'mint','','old_vet','{"origin":"road","level":23}');
INSERT INTO instagib_item_events VALUES(22,'rVE5MsFaWviT',1798162191268,'mint','','old_vet','{"origin":"road","level":29}');
INSERT INTO instagib_item_events VALUES(23,'BdJ60OJteUZM',1798162191268,'mint','','old_vet','{"origin":"road","level":31}');
INSERT INTO instagib_item_events VALUES(24,'kfxejDq1Npmi',1798162191268,'mint','','old_vet','{"origin":"road","level":33}');
INSERT INTO instagib_item_events VALUES(25,'_Nk47dEun1wr',1798162191268,'mint','','old_vet','{"origin":"road","level":35}');
INSERT INTO instagib_item_events VALUES(26,'sJnxWdBxwPxm',1798162191270,'mint','','old_vet','{"origin":"road","level":37}');
INSERT INTO instagib_item_events VALUES(27,'vCF5xY9iJVKF',1798162191271,'mint','','old_vet','{"origin":"road","level":39}');
INSERT INTO instagib_item_events VALUES(28,'Rx7ul1i7tzNL',1798162191275,'mint','','old_vet','{"origin":"road","level":41}');
INSERT INTO instagib_item_events VALUES(29,'bkWdvKOthHqx',1798162191278,'mint','','old_vet','{"origin":"road","level":43}');
INSERT INTO instagib_item_events VALUES(30,'aHUB7IgUAO9W',1798162191281,'mint','','old_vet','{"origin":"road","level":45}');
INSERT INTO instagib_item_events VALUES(31,'OoaGfnTDbZhg',1798162191289,'mint','','old_vet','{"origin":"road","level":50}');
INSERT INTO instagib_item_events VALUES(32,'Np1asZn_poK0',1798162191292,'mint','','old_max','{"origin":"road","level":2}');
INSERT INTO instagib_item_events VALUES(33,'2s0nlnOuNU1L',1798162191292,'mint','','old_max','{"origin":"road","level":4}');
INSERT INTO instagib_item_events VALUES(34,'Vgo_m3xoYFcY',1798162191292,'mint','','old_max','{"origin":"road","level":5}');
INSERT INTO instagib_item_events VALUES(35,'P0ZDVn6Qje3k',1798162191292,'mint','','old_max','{"origin":"road","level":7}');
INSERT INTO instagib_item_events VALUES(36,'5gzmHbkFDaKw',1798162191292,'mint','','old_max','{"origin":"road","level":9}');
INSERT INTO instagib_item_events VALUES(37,'2w1ZOhj6X34z',1798162191292,'mint','','old_max','{"origin":"road","level":13}');
INSERT INTO instagib_item_events VALUES(38,'lr38JFpiiSt4',1798162191292,'mint','','old_max','{"origin":"road","level":15}');
INSERT INTO instagib_item_events VALUES(39,'iXkNF0-RLGZ3',1798162191292,'mint','','old_max','{"origin":"road","level":17}');
INSERT INTO instagib_item_events VALUES(40,'fNr-q4eJrAA2',1798162191292,'mint','','old_max','{"origin":"road","level":19}');
INSERT INTO instagib_item_events VALUES(41,'WzXQRHwmqGqu',1798162191292,'mint','','old_max','{"origin":"road","level":21}');
INSERT INTO instagib_item_events VALUES(42,'Ki691Z27_SgP',1798162191292,'mint','','old_max','{"origin":"road","level":23}');
INSERT INTO instagib_item_events VALUES(43,'UOIbZyJ88zhG',1798162191292,'mint','','old_max','{"origin":"road","level":29}');
INSERT INTO instagib_item_events VALUES(44,'KrnOYwuXwgwg',1798162191292,'mint','','old_max','{"origin":"road","level":31}');
INSERT INTO instagib_item_events VALUES(45,'5dM6wT-i_OzB',1798162191292,'mint','','old_max','{"origin":"road","level":33}');
INSERT INTO instagib_item_events VALUES(46,'hnBlo_RFc6Yk',1798162191292,'mint','','old_max','{"origin":"road","level":35}');
INSERT INTO instagib_item_events VALUES(47,'XXUSYG5_YlXz',1798162191292,'mint','','old_max','{"origin":"road","level":37}');
INSERT INTO instagib_item_events VALUES(48,'7fLgNklM5cB3',1798162191292,'mint','','old_max','{"origin":"road","level":39}');
INSERT INTO instagib_item_events VALUES(49,'PzIdeL9nHrNl',1798162191292,'mint','','old_max','{"origin":"road","level":41}');
INSERT INTO instagib_item_events VALUES(50,'GGJFXiNsuZAx',1798162191292,'mint','','old_max','{"origin":"road","level":43}');
INSERT INTO instagib_item_events VALUES(51,'BCAen9WeVei9',1798162191292,'mint','','old_max','{"origin":"road","level":45}');
INSERT INTO instagib_item_events VALUES(52,'7OP8f37ft0Nx',1798162191292,'mint','','old_max','{"origin":"road","level":50}');
INSERT INTO instagib_item_events VALUES(53,'Ujssr44dXtPU',1798162191292,'mint','','old_max','{"origin":"road","level":53}');
INSERT INTO instagib_item_events VALUES(54,'C2mA2z1pB1rO',1798162191292,'mint','','old_max','{"origin":"road","level":56}');
INSERT INTO instagib_item_events VALUES(55,'auHo_ZUpz4M8',1798162191292,'mint','','old_max','{"origin":"road","level":59}');
INSERT INTO instagib_item_events VALUES(56,'TwpU0Qw_g22S',1798162191293,'mint','','old_max','{"origin":"road","level":68}');
INSERT INTO instagib_item_events VALUES(57,'vcnui_mLP8AN',1798162191300,'mint','','old_staff','{"origin":"admin","staff":true}');
INSERT INTO instagib_item_events VALUES(58,'uZ02vcsqcI4i',1798162191300,'mint','','old_staff','{"origin":"admin","staff":true}');
INSERT INTO instagib_item_events VALUES(59,'w0WF-4JUZ-Y0',1798162191300,'mint','','old_staff','{"origin":"admin","staff":true}');
INSERT INTO instagib_item_events VALUES(60,'TALYkeV0rVWs',1798162191300,'mint','','old_staff','{"origin":"admin","staff":true}');
INSERT INTO instagib_item_events VALUES(61,'KboppoOoVNFe',1798162191300,'mint','','old_staff','{"origin":"admin","staff":true}');
INSERT INTO instagib_item_events VALUES(62,'tMAmG9ue5Orh',1798162191300,'mint','','old_staff','{"origin":"road","level":2}');
INSERT INTO instagib_item_events VALUES(63,'D5P40uOxrktz',1798162191300,'mint','','old_staff','{"origin":"road","level":4}');
INSERT INTO instagib_item_events VALUES(64,'zbHbAZj-69ds',1798162191300,'mint','','old_staff','{"origin":"road","level":5}');
INSERT INTO instagib_item_events VALUES(65,'1RyEhR4IdNCi',1798162191300,'mint','','old_staff','{"origin":"road","level":7}');
INSERT INTO instagib_item_events VALUES(66,'0M4Dw78V3SUy',1798162191300,'mint','','old_staff','{"origin":"road","level":9}');
INSERT INTO instagib_item_events VALUES(67,'DYwsLOl_Mfci',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(68,'dxym93ekQdzr',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(69,'UOdzBRMojXLQ',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(70,'JsoiqhXydSNb',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(71,'s1YnehSijtjR',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(72,'NUue4w7xgerD',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(73,'At1y9qUf9Lxp',1798162191308,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(74,'gFI9NUBL0HFn',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(75,'0dKh6F4ESaXS',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(76,'lKbhz05yP2eM',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(77,'W0iGTcxhSrcM',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(78,'UE6uL8d0m_qI',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(79,'e4WXUXDovpRo',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(80,'reBAY9m37q2o',1798162191309,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(81,'6bSsM_xmDFFf',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(82,'h5LK0zfpXfVq',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(83,'swTXvGVfEZFM',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(84,'31V1nI2AkstC',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(85,'ZmtuG1QMRdtR',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(86,'7pp4sbmlpwGS',1798162191310,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(87,'PIjO1Yr3A4MW',1798162191311,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(88,'WFu_8J7t6hU3',1798162191311,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(89,'9CQLVQtiNTCi',1798162191311,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(90,'2N0fBNMvZs89',1798162191311,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(91,'P7aJB8kNQFga',1798162191311,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(92,'thWkc-7uDgX2',1798162191312,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(93,'2jcAYHDhnvbV',1798162191313,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(94,'T6ahseRSwOKg',1798162191313,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(95,'OTAVR7zxM5mR',1798162191313,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(96,'mjJDIH7UCBev',1798162191314,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(97,'SUMyrRi4biB6',1798162191315,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(98,'n18id97I89Va',1798162191316,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(99,'uVw_3yJLf2-Z',1798162191316,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(100,'WXGy82ntMvuu',1798162191316,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(101,'ZhDkMhptjiOc',1798162191317,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(102,'3Ii9fppdX3_T',1798162191318,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(103,'MLf-kDimCfY0',1798162191318,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(104,'QawAGVCeQ9Qz',1798162191319,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(105,'XBmusN4nlemg',1798162191319,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(106,'EMz2elqM9Mds',1798162191320,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(107,'XrDJqpZYNvBG',1798162191324,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(108,'UGXFkzc8rs8O',1798162191324,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(109,'CwSY3KNSFEg8',1798162191325,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(110,'EilAwrFsyk4A',1798162191325,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(111,'F-2L7GqO4ZhM',1798162191326,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(112,'dY0ar4OIe1M9',1798162191327,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(113,'27ePBVzp3pMp',1798162191327,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(114,'zUFkL0iDygJl',1798162191328,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(115,'ew_oylIvOI5k',1798162191328,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(116,'zIWlyuRk0oY4',1798162191328,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(117,'xtubS-EN87Bm',1798162191328,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(118,'DRmDpuD0mTCv',1798162191329,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(119,'vB4OOErIOb8D',1798162191329,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(120,'iyuW8jxANi_G',1798162191329,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(121,'T6nWlc4YwDG9',1798162191329,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(122,'wlFQONET5SY2',1798162191329,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(123,'t8CBggfhLNlO',1798162191330,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(124,'Y5Xv5xOlPMv5',1798162191330,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(125,'QHXPmyDUGJOi',1798162191331,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(126,'pnDDQ92_eo4W',1798162191331,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(127,'25WrLe3t2cOr',1798162191331,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(128,'Gkcja8n-0Igm',1798162191332,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(129,'mCqzXQlMp9zX',1798162191333,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(130,'aDTdtpZnb9JG',1798162191333,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(131,'Lsq8abGbJCbY',1798162191334,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(132,'IExJ7NaFpQQg',1798162191334,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(133,'7GTybbOxdWTR',1798162191335,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(134,'AxbyKtnZAUnP',1798162191335,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(135,'AnKV2sPwFKoM',1798162191335,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(136,'6j9Mazb5HXr-',1798162191336,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(137,'EMUxIAT0b56I',1798162191337,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(138,'vWxOiarbPMxE',1798162191337,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(139,'hbASk_CRBt-K',1798162191337,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(140,'3nKblra8AVai',1798162191338,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(141,'toGkbJLlaDHb',1798162191338,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(142,'vnd4qTy-tJ-1',1798162191338,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(143,'nI-H1pd5VAua',1798162191338,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(144,'vkIpDVobGcaa',1798162191338,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(145,'0BawK15AxzyG',1798162191339,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(146,'NNBRmFeFgADh',1798162191339,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(147,'Ee46Hcy-hIbj',1798162191339,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(148,'U0TfpfxTLhn3',1798162191339,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(149,'TTPvJpgMmM-_',1798162191340,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(150,'WytOs31ttciZ',1798162191340,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(151,'BkhlturTml0H',1798162191340,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(152,'xBUJ9GUJJKHx',1798162191340,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(153,'oB6wJIDApCYT',1798162191341,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(154,'y_Ojq-MBHpuw',1798162191341,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(155,'xbUSut0Y3O6F',1798162191342,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(156,'zQqQRMC_vh6x',1798162191342,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(157,'5iZaHUKEgeyz',1798162191342,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(158,'B2M2fmWOzhHh',1798162191343,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(159,'um56ktAtKoRC',1798162191343,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(160,'0mhyoxGrGEzH',1798162191343,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(161,'ANUiy2e3Yum1',1798162191344,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(162,'CqCuvKd8918p',1798162191344,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(163,'D8FoT1fJ8zi4',1798162191344,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(164,'7Fe7EqOd075E',1798162191345,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(165,'8ZrPBbMRNYr_',1798162191345,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(166,'L3d_WRPyoo9M',1798162191345,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(167,'RUcuZiOOOt_p',1798162191345,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(168,'OLyp_YWi2CDn',1798162191345,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(169,'QjrAovCU6Wy7',1798162191346,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(170,'AFVP5Y2gk-sS',1798162191346,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(171,'_5NgHo9Q1iqd',1798162191346,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(172,'BcNL4H7X82Cz',1798162191346,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(173,'fBCWNGRLDqNJ',1798162191347,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(174,'J6_kyOUj7Aqx',1798162191347,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(175,'KRCg6XuhW-kF',1798162191347,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(176,'ogRfZ85ufgQC',1798162191347,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(177,'W7wc-aJt6_fy',1798162191348,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(178,'iMkqphYp53Lk',1798162191348,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(179,'j6tIs_cNmJVg',1798162191348,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(180,'gu4RKg-xHq1V',1798162191348,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(181,'kLwyvbbj1iOM',1798162191349,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(182,'BC2gomiBhE2y',1798162191349,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(183,'v4FodmgQUFu9',1798162191349,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(184,'jNMlIHZfMZn0',1798162191349,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(185,'XUvBKmSu9yC-',1798162191350,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(186,'b4VTsbz3_2Dp',1798162191350,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(187,'CvvxBxlUqRnC',1798162191350,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(188,'L_poHfEWJJME',1798162191350,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(189,'9KEnQyXnr811',1798162191351,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(190,'Qt0HH_vifGqd',1798162191351,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(191,'iyQP9T-XYbFy',1798162191352,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(192,'ijNfRxK2qX5c',1798162191352,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(193,'zlO6O1rq4tqb',1798162191352,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(194,'-XoWA_HQx-6x',1798162191352,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(195,'UoqlaWlrITLY',1798162191353,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(196,'GXzdAskxtfDf',1798162191353,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(197,'kxJslksJ4YdO',1798162191353,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(198,'M6S9LnMCl6KJ',1798162191354,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(199,'YSUKzgX9eTMA',1798162191354,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(200,'M3UUKwyOl7cm',1798162191354,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(201,'nTJZrMbTvXzT',1798162191355,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(202,'zq9BPscL4fcX',1798162191355,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(203,'lG2e6g3mNenX',1798162191355,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(204,'H-N0wlvwDgAO',1798162191355,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(205,'HCQvtqWZBwA2',1798162191356,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(206,'BW-Hs4Vg_RAw',1798162191356,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(207,'4stQKXllZnJV',1798162191356,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(208,'5qygFZRv-Ctf',1798162191356,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(209,'-ck63geI2BC_',1798162191357,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(210,'usqMLrBiPe0e',1798162191357,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(211,'S71RFOCJTDLY',1798162191358,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(212,'_dHcsUd6sh0c',1798162191358,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(213,'oVTpQi2abSSu',1798162191358,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(214,'2RTIJ0nENmSb',1798162191359,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(215,'kYcdge3jpTce',1798162191360,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(216,'gd22Z0oq0CPJ',1798162191360,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(217,'iXmody2ZPCHN',1798162191360,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(218,'7jcmeXqUG4TX',1798162191360,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(219,'o2vrBQrkWt-0',1798162191364,'mint','','old_vet','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(220,'JJ87x6ydxEwe',1798162191365,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(221,'xnJsgeL0o-4Q',1798162191366,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(222,'gwZxUuE0rAZE',1798162191366,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(223,'wWkmzPN7ODiD',1798162191366,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(224,'XFNaZapZOSAK',1798162191366,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(225,'0eWsiJWVMoYu',1798162191367,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(226,'3T5AUuGcZbYI',1798162191368,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(227,'gnBCkA9TCWCt',1798162191368,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(228,'aBwJcskBVWK9',1798162191368,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(229,'88_OkOX0cE4D',1798162191369,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(230,'uNW0SPyOLvHa',1798162191369,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(231,'vC2lErYkmmGf',1798162191370,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(232,'DhBYh9EVtFk-',1798162191370,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(233,'YDl--nCW3fm0',1798162191370,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(234,'wC9XvjGtVVmE',1798162191371,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(235,'ic0rDUhsUPMg',1798162191371,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(236,'q-aPRIHJJvgt',1798162191372,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(237,'j17XEmTC-1MT',1798162191375,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(238,'vz_8ykidJCNz',1798162191376,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(239,'kQGsI4yJ9O9v',1798162191377,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(240,'_gNIoHJAvXAC',1798162191378,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(241,'jrTgqHEYPr49',1798162191378,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(242,'vOG9LBcxhecx',1798162191379,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(243,'gaJ0OAJXDzX6',1798162191379,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(244,'SFcyQXjTDTd_',1798162191381,'mint','','old_max','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(245,'ZZ5eSi_4jI2N',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(246,'c-aAis825-gA',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(247,'1N8Y7zf6CVYb',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(248,'_l1xX-shtmkZ',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(249,'oQBeLWzdI5kO',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(250,'PBxZk8_-ASvj',1790856000000,'mint','','old_mid','{"origin":"case"}');
INSERT INTO instagib_item_events VALUES(251,'2N0fBNMvZs89',1798162191426,'list','old_vet','','{"price":9000,"fee":180,"listing":1}');
INSERT INTO instagib_item_events VALUES(252,'_gNIoHJAvXAC',1798162191426,'list','old_max','','{"price":700,"fee":14,"listing":2}');
INSERT INTO instagib_item_events VALUES(253,'_gNIoHJAvXAC',1798184290819,'sale','old_max','old_vet','{"price":700,"tax":70,"listing":2}');
INSERT INTO instagib_item_events VALUES(254,'DYwsLOl_Mfci',1798184290840,'trade','old_vet','old_max','{"trade":3}');
INSERT INTO instagib_item_events VALUES(255,'JJ87x6ydxEwe',1798184290840,'trade','old_max','old_vet','{"trade":3}');
INSERT INTO instagib_item_events VALUES(256,'UOdzBRMojXLQ',1798184290847,'list','old_vet','','{"price":400,"fee":8,"listing":3}');
INSERT INTO instagib_item_events VALUES(257,'gwZxUuE0rAZE',1798184290857,'list','old_max','','{"price":400,"fee":8,"listing":4}');
CREATE TABLE instagib_mint_counters (
  def  TEXT PRIMARY KEY,
  next INTEGER NOT NULL
);
INSERT INTO instagib_mint_counters VALUES('hat.baseball',7);
INSERT INTO instagib_mint_counters VALUES('emote.salute',6);
INSERT INTO instagib_mint_counters VALUES('rail.plasma',6);
INSERT INTO instagib_mint_counters VALUES('emote.wave',6);
INSERT INTO instagib_mint_counters VALUES('nova',6);
INSERT INTO instagib_mint_counters VALUES('name.gold',5);
INSERT INTO instagib_mint_counters VALUES('gun.crimson',5);
INSERT INTO instagib_mint_counters VALUES('spawn.ring',5);
INSERT INTO instagib_mint_counters VALUES('hat.graduation',7);
INSERT INTO instagib_mint_counters VALUES('starburst',5);
INSERT INTO instagib_mint_counters VALUES('rail.toxic',4);
INSERT INTO instagib_mint_counters VALUES('emote.spin',4);
INSERT INTO instagib_mint_counters VALUES('gun.toxic',4);
INSERT INTO instagib_mint_counters VALUES('name.crimson',4);
INSERT INTO instagib_mint_counters VALUES('hat.propeller',5);
INSERT INTO instagib_mint_counters VALUES('confetti',4);
INSERT INTO instagib_mint_counters VALUES('emote.beckon',4);
INSERT INTO instagib_mint_counters VALUES('gun.arctic',4);
INSERT INTO instagib_mint_counters VALUES('gibstorm',4);
INSERT INTO instagib_mint_counters VALUES('rail.void',4);
INSERT INTO instagib_mint_counters VALUES('rail.spectrum',4);
INSERT INTO instagib_mint_counters VALUES('emote.flourish',3);
INSERT INTO instagib_mint_counters VALUES('name.white',3);
INSERT INTO instagib_mint_counters VALUES('derez',3);
INSERT INTO instagib_mint_counters VALUES('gun.glitch',3);
INSERT INTO instagib_mint_counters VALUES('hat.sovereign',2);
INSERT INTO instagib_mint_counters VALUES('back.sovereign',2);
INSERT INTO instagib_mint_counters VALUES('face.sovereign',2);
INSERT INTO instagib_mint_counters VALUES('rail.admin',2);
INSERT INTO instagib_mint_counters VALUES('gun.admin',2);
INSERT INTO instagib_mint_counters VALUES('hat.cap',3);
INSERT INTO instagib_mint_counters VALUES('hat.beanie',3);
INSERT INTO instagib_mint_counters VALUES('hat.bandana',3);
INSERT INTO instagib_mint_counters VALUES('hat.party',3);
INSERT INTO instagib_mint_counters VALUES('hat.hardhat',4);
INSERT INTO instagib_mint_counters VALUES('hat.headphones',4);
INSERT INTO instagib_mint_counters VALUES('hat.beret',4);
INSERT INTO instagib_mint_counters VALUES('hat.cone',4);
INSERT INTO instagib_mint_counters VALUES('hat.chef',4);
INSERT INTO instagib_mint_counters VALUES('hat.tophat',3);
INSERT INTO instagib_mint_counters VALUES('hat.cowboy',3);
INSERT INTO instagib_mint_counters VALUES('hat.fedora',3);
INSERT INTO instagib_mint_counters VALUES('hat.catears',3);
INSERT INTO instagib_mint_counters VALUES('hat.wizard',3);
INSERT INTO instagib_mint_counters VALUES('hat.viking',3);
INSERT INTO instagib_mint_counters VALUES('hat.pirate',3);
INSERT INTO instagib_mint_counters VALUES('hat.devil',3);
INSERT INTO instagib_mint_counters VALUES('hat.samurai',3);
INSERT INTO instagib_mint_counters VALUES('hat.knight',3);
INSERT INTO instagib_mint_counters VALUES('hat.jester',3);
INSERT INTO instagib_mint_counters VALUES('hat.crown',3);
INSERT INTO instagib_mint_counters VALUES('hat.halo.relic',3);
INSERT INTO instagib_mint_counters VALUES('face.aviators',2);
INSERT INTO instagib_mint_counters VALUES('face.moustache',2);
INSERT INTO instagib_mint_counters VALUES('face.shades',2);
INSERT INTO instagib_mint_counters VALUES('face.goggles',2);
INSERT INTO instagib_mint_counters VALUES('face.bandit',2);
INSERT INTO instagib_mint_counters VALUES('face.monocle',2);
INSERT INTO instagib_mint_counters VALUES('face.gasmask',2);
INSERT INTO instagib_mint_counters VALUES('face.hockey',2);
INSERT INTO instagib_mint_counters VALUES('face.cyber',2);
INSERT INTO instagib_mint_counters VALUES('face.skull',2);
INSERT INTO instagib_mint_counters VALUES('back.pack',2);
INSERT INTO instagib_mint_counters VALUES('back.quiver',2);
INSERT INTO instagib_mint_counters VALUES('back.radio',2);
INSERT INTO instagib_mint_counters VALUES('back.cape.crimson',2);
INSERT INTO instagib_mint_counters VALUES('back.jetpack',2);
INSERT INTO instagib_mint_counters VALUES('back.katana',2);
INSERT INTO instagib_mint_counters VALUES('back.shield',2);
INSERT INTO instagib_mint_counters VALUES('back.wings.bat',2);
INSERT INTO instagib_mint_counters VALUES('back.guitar',2);
INSERT INTO instagib_mint_counters VALUES('back.cape.royal',2);
INSERT INTO instagib_mint_counters VALUES('back.wings.angel',2);
INSERT INTO instagib_mint_counters VALUES('back.wings.energy',2);
INSERT INTO instagib_mint_counters VALUES('dye.signal',2);
INSERT INTO instagib_mint_counters VALUES('dye.tangerine',2);
INSERT INTO instagib_mint_counters VALUES('dye.canary',2);
INSERT INTO instagib_mint_counters VALUES('dye.lime',2);
INSERT INTO instagib_mint_counters VALUES('dye.teal',2);
INSERT INTO instagib_mint_counters VALUES('dye.sky',2);
INSERT INTO instagib_mint_counters VALUES('dye.grape',2);
INSERT INTO instagib_mint_counters VALUES('dye.bubblegum',2);
INSERT INTO instagib_mint_counters VALUES('dye.bone',2);
INSERT INTO instagib_mint_counters VALUES('dye.slate',2);
INSERT INTO instagib_mint_counters VALUES('dye.sand',2);
INSERT INTO instagib_mint_counters VALUES('dye.mint',2);
INSERT INTO instagib_mint_counters VALUES('dye.lavender',2);
INSERT INTO instagib_mint_counters VALUES('dye.rosegold',2);
INSERT INTO instagib_mint_counters VALUES('dye.copper',2);
INSERT INTO instagib_mint_counters VALUES('dye.cobaltmetal',2);
INSERT INTO instagib_mint_counters VALUES('dye.sunset',2);
INSERT INTO instagib_mint_counters VALUES('dye.deepsea',2);
INSERT INTO instagib_mint_counters VALUES('dye.toxic',2);
INSERT INTO instagib_mint_counters VALUES('dye.frostbite',2);
INSERT INTO instagib_mint_counters VALUES('dye.dusk',2);
INSERT INTO instagib_mint_counters VALUES('dye.hazard',2);
INSERT INTO instagib_mint_counters VALUES('dye.candy',2);
INSERT INTO instagib_mint_counters VALUES('dye.chrome',2);
INSERT INTO instagib_mint_counters VALUES('dye.gold',2);
INSERT INTO instagib_mint_counters VALUES('dye.pearl',2);
INSERT INTO instagib_mint_counters VALUES('dye.neontiger',2);
INSERT INTO instagib_mint_counters VALUES('dye.chroma',2);
INSERT INTO instagib_mint_counters VALUES('dye.hologram',2);
INSERT INTO instagib_mint_counters VALUES('dye.aurora',2);
INSERT INTO instagib_mint_counters VALUES('dye.circuit',2);
INSERT INTO instagib_mint_counters VALUES('dye.magma',2);
INSERT INTO instagib_mint_counters VALUES('dye.spectre',2);
INSERT INTO instagib_mint_counters VALUES('dye.void',2);
INSERT INTO instagib_mint_counters VALUES('dye.nebula',2);
INSERT INTO instagib_mint_counters VALUES('gun.carbon',2);
INSERT INTO instagib_mint_counters VALUES('gun.gold',2);
INSERT INTO instagib_mint_counters VALUES('gun.void',2);
INSERT INTO instagib_mint_counters VALUES('gun.hazard',2);
INSERT INTO instagib_mint_counters VALUES('gun.ratz',2);
INSERT INTO instagib_mint_counters VALUES('gun.plasma',2);
INSERT INTO instagib_mint_counters VALUES('gun.spectrum',2);
INSERT INTO instagib_mint_counters VALUES('gun.olive',2);
INSERT INTO instagib_mint_counters VALUES('gun.desert',2);
INSERT INTO instagib_mint_counters VALUES('gun.urban',2);
INSERT INTO instagib_mint_counters VALUES('gun.dragon',2);
INSERT INTO instagib_mint_counters VALUES('gun.tesla',2);
INSERT INTO instagib_mint_counters VALUES('gun.reaper',2);
INSERT INTO instagib_mint_counters VALUES('gun.seraph',2);
INSERT INTO instagib_mint_counters VALUES('gun.oblivion',2);
INSERT INTO instagib_mint_counters VALUES('gun.celestial',2);
INSERT INTO instagib_mint_counters VALUES('rail.ember',2);
INSERT INTO instagib_mint_counters VALUES('rail.gold',2);
INSERT INTO instagib_mint_counters VALUES('rail.white',2);
INSERT INTO instagib_mint_counters VALUES('rail.crimson',2);
INSERT INTO instagib_mint_counters VALUES('rail.ratz',2);
INSERT INTO instagib_mint_counters VALUES('voxel',2);
INSERT INTO instagib_mint_counters VALUES('ember',2);
INSERT INTO instagib_mint_counters VALUES('singularity',2);
INSERT INTO instagib_mint_counters VALUES('shatter',2);
INSERT INTO instagib_mint_counters VALUES('vaporize',2);
INSERT INTO instagib_mint_counters VALUES('overload',2);
INSERT INTO instagib_mint_counters VALUES('prism',2);
INSERT INTO instagib_mint_counters VALUES('spawn.ember',2);
INSERT INTO instagib_mint_counters VALUES('spawn.rift',2);
INSERT INTO instagib_mint_counters VALUES('emote.flex',2);
INSERT INTO instagib_mint_counters VALUES('emote.dance',2);
INSERT INTO instagib_mint_counters VALUES('emote.slowclap',2);
INSERT INTO instagib_mint_counters VALUES('emote.laugh',2);
INSERT INTO instagib_mint_counters VALUES('emote.headbang',2);
INSERT INTO instagib_mint_counters VALUES('emote.kneel',2);
INSERT INTO instagib_mint_counters VALUES('emote.robot',2);
INSERT INTO instagib_mint_counters VALUES('emote.airguitar',2);
INSERT INTO instagib_mint_counters VALUES('emote.railspin',2);
INSERT INTO instagib_mint_counters VALUES('emote.facepalm',2);
INSERT INTO instagib_mint_counters VALUES('emote.pushups',2);
INSERT INTO instagib_mint_counters VALUES('emote.crab',2);
INSERT INTO instagib_mint_counters VALUES('emote.gg',2);
INSERT INTO instagib_mint_counters VALUES('emote.teatime',2);
INSERT INTO instagib_mint_counters VALUES('emote.tpose',2);
INSERT INTO instagib_mint_counters VALUES('emote.micdrop',2);
INSERT INTO instagib_mint_counters VALUES('emote.takethel',2);
INSERT INTO instagib_mint_counters VALUES('name.toxic',2);
INSERT INTO instagib_mint_counters VALUES('name.violet',2);
CREATE TABLE instagib_market (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  uid       TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  price     INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  state     TEXT NOT NULL DEFAULT 'active',
  buyer_id  TEXT NOT NULL DEFAULT '',
  sold_at   INTEGER NOT NULL DEFAULT 0
, def TEXT NOT NULL DEFAULT '', quality TEXT NOT NULL DEFAULT '[]', seller_net TEXT NOT NULL DEFAULT '');
INSERT INTO instagib_market VALUES(1,'2N0fBNMvZs89','old_vet',9000,1798162191426,'active','',0,'hat.crown','["unusual"]','');
INSERT INTO instagib_market VALUES(2,'_gNIoHJAvXAC','old_max',700,1798162191426,'sold','old_vet',1798184290819,'hat.samurai','[]','');
INSERT INTO instagib_market VALUES(3,'UOdzBRMojXLQ','old_vet',400,1798184290847,'active','',0,'hat.bandana','["unusual"]','x');
INSERT INTO instagib_market VALUES(4,'gwZxUuE0rAZE','old_max',400,1798184290857,'active','',0,'hat.bandana','[]','y');
CREATE TABLE instagib_trades (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id      TEXT NOT NULL,
  to_id        TEXT NOT NULL,
  give         TEXT NOT NULL DEFAULT '[]',
  get          TEXT NOT NULL DEFAULT '[]',
  give_credits INTEGER NOT NULL DEFAULT 0,
  get_credits  INTEGER NOT NULL DEFAULT 0,
  note         TEXT NOT NULL DEFAULT '',
  state        TEXT NOT NULL DEFAULT 'pending',
  created_at   INTEGER NOT NULL,
  resolved_at  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO instagib_trades VALUES(1,'old_mid','old_max','["1N8Y7zf6CVYb","PBxZk8_-ASvj"]','["kQGsI4yJ9O9v"]',100,0,'swap','pending',1798184290814,0);
INSERT INTO instagib_trades VALUES(2,'old_max','old_vet','["vz_8ykidJCNz"]','["_dHcsUd6sh0c"]',0,50,'','pending',1798184290814,0);
INSERT INTO instagib_trades VALUES(3,'old_vet','old_max','["DYwsLOl_Mfci"]','["JJ87x6ydxEwe"]',5,0,'swap OldMax?','accepted',1798184290830,1798184290840);
INSERT INTO instagib_trades VALUES(4,'old_max','old_vet','["xnJsgeL0o-4Q"]','["dxym93ekQdzr"]',0,0,'for you, OldVet','declined',1798184290843,1798184290844);
CREATE TABLE instagib_meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
INSERT INTO instagib_meta VALUES('econ_v3_at','1798162191221');
CREATE TABLE instagib_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,
  event      TEXT NOT NULL,
  actor_id   TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  target_id  TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT '',
  ip         TEXT NOT NULL DEFAULT ''
);
INSERT INTO instagib_audit VALUES(1,1798162191224,'econ.onboard','','','old_fresh','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(2,1798162191228,'econ.onboard','','','old_one','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(3,1790856000000,'match','old_one','old_one','','{"kills":3,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(4,1798162191241,'econ.onboard','','','old_mid','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(5,1790856000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(6,1790884800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(7,1790913600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(8,1790942400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(9,1790971200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(10,1791000000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(11,1791028800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(12,1791057600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(13,1791086400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(14,1791115200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(15,1791144000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(16,1791172800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(17,1791201600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(18,1791230400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(19,1791259200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(20,1791288000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(21,1791316800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(22,1791345600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(23,1791374400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(24,1791403200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(25,1791432000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(26,1791460800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(27,1791489600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(28,1791518400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(29,1791547200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(30,1791576000000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(31,1791604800000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(32,1791633600000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(33,1791662400000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(34,1791691200000,'match','old_mid','old_mid','','{"kills":9,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(35,1798162191267,'econ.onboard','','','old_vet','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(36,1790856000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(37,1790884800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(38,1790913600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(39,1790942400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(40,1790971200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(41,1791000000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(42,1791028800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(43,1791057600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(44,1791086400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(45,1791115200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(46,1791144000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(47,1791172800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(48,1791201600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(49,1791230400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(50,1791259200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(51,1791288000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(52,1791316800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(53,1791345600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(54,1791374400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(55,1791403200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(56,1791432000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(57,1791460800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(58,1791489600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(59,1791518400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(60,1791547200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(61,1791576000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(62,1791604800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(63,1791633600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(64,1791662400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(65,1791691200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(66,1791720000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(67,1791748800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(68,1791777600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(69,1791806400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(70,1791835200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(71,1791864000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(72,1791892800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(73,1791921600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(74,1791950400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(75,1791979200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(76,1792008000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(77,1792036800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(78,1792065600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(79,1792094400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(80,1792123200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(81,1792152000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(82,1792180800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(83,1792209600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(84,1792238400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(85,1792267200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(86,1792296000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(87,1792324800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(88,1792353600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(89,1792382400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(90,1792411200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(91,1792440000000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(92,1792468800000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(93,1792497600000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(94,1792526400000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(95,1792555200000,'match','old_vet','old_vet','','{"kills":25,"won":true,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(96,1798162191292,'econ.onboard','','','old_max','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(97,1790856000000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(98,1790884800000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(99,1790913600000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(100,1790942400000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(101,1790971200000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(102,1791000000000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(103,1791028800000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(104,1791057600000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(105,1791086400000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(106,1791115200000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(107,1791144000000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(108,1791172800000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(109,1791201600000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(110,1791230400000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(111,1791259200000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(112,1791288000000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(113,1791316800000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(114,1791345600000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(115,1791374400000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(116,1791403200000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(117,1791432000000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(118,1791460800000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(119,1791489600000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(120,1791518400000,'match','old_max','old_max','','{"kills":21,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(121,1798162191300,'econ.onboard','','','old_staff','{"level":1,"credits":325,"rolls":3,"road":0,"staff":0,"legacyEquipped":{},"legacyCaseKeys":0}','');
INSERT INTO instagib_audit VALUES(122,1790856000000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(123,1790884800000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(124,1790913600000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(125,1790942400000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(126,1790971200000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(127,1791000000000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(128,1791028800000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(129,1791057600000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(130,1791086400000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(131,1791115200000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"ffa"}','');
INSERT INTO instagib_audit VALUES(132,1791144000000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"tdm"}','');
INSERT INTO instagib_audit VALUES(133,1791172800000,'match','old_staff','old_staff','','{"kills":9,"won":false,"offline":false,"mode":"duel"}','');
INSERT INTO instagib_audit VALUES(134,1798162191426,'market.list','old_vet','','2N0fBNMvZs89','{"def":"hat.crown","price":9000,"fee":180,"listing":1}','');
INSERT INTO instagib_audit VALUES(135,1798162191426,'market.list','old_max','','_gNIoHJAvXAC','{"def":"hat.samurai","price":700,"fee":14,"listing":2}','');
INSERT INTO instagib_audit VALUES(136,1798162191427,'trade.offer','old_mid','','old_max','{"trade":1,"give":["1N8Y7zf6CVYb","PBxZk8_-ASvj"],"get":["kQGsI4yJ9O9v"],"giveCredits":100,"getCredits":0}','');
INSERT INTO instagib_audit VALUES(137,1798162191430,'trade.offer','old_max','','old_vet','{"trade":2,"give":["vz_8ykidJCNz"],"get":["_dHcsUd6sh0c"],"giveCredits":0,"getCredits":50}','');
INSERT INTO instagib_audit VALUES(138,1798184290822,'market.sale','old_vet','','old_max','{"listing":2,"uid":"_gNIoHJAvXAC","def":"hat.samurai","price":700,"tax":70}','');
INSERT INTO instagib_audit VALUES(139,1798184290830,'trade.offer','old_vet','','old_max','{"trade":3,"give":["DYwsLOl_Mfci"],"get":["JJ87x6ydxEwe"],"giveCredits":5,"getCredits":0}','');
INSERT INTO instagib_audit VALUES(140,1798184290840,'trade.accept','old_max','','old_vet','{"trade":3,"give":["DYwsLOl_Mfci"],"get":["JJ87x6ydxEwe"],"giveCredits":5,"getCredits":0}','');
INSERT INTO instagib_audit VALUES(141,1798184290843,'trade.offer','old_max','','old_vet','{"trade":4,"give":["xnJsgeL0o-4Q"],"get":["dxym93ekQdzr"],"giveCredits":0,"getCredits":0}','');
INSERT INTO instagib_audit VALUES(142,1798184290844,'trade.declined','old_vet','','old_max','{"trade":4}','');
INSERT INTO instagib_audit VALUES(143,1798184290847,'market.list','old_vet','','UOdzBRMojXLQ','{"def":"hat.bandana","price":400,"fee":8,"listing":3}','');
INSERT INTO instagib_audit VALUES(144,1798184290857,'market.list','old_max','','gwZxUuE0rAZE','{"def":"hat.bandana","price":400,"fee":8,"listing":4}','');
INSERT INTO instagib_audit VALUES(145,1798184290886,'ranked.match','old_vet','OldVet','old_max','{"winnerRating":1020,"loserRating":980,"dW":20,"dL":-20,"weight":1,"loser":"OldMax"}','');
INSERT INTO instagib_audit VALUES(146,1798184290922,'ranked.match','old_max','OldMax','old_vet','{"winnerRating":1002,"loserRating":998,"dW":22,"dL":-22,"weight":1,"loser":"OldVet"}','');
CREATE TABLE instagib_feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          INTEGER NOT NULL,
  player_id   TEXT NOT NULL DEFAULT '',
  player_name TEXT NOT NULL DEFAULT '',
  type        TEXT NOT NULL DEFAULT 'general',
  title       TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open',
  ip          TEXT NOT NULL DEFAULT '',
  user_agent  TEXT NOT NULL DEFAULT '',
  updated_at  INTEGER NOT NULL
);
CREATE TABLE instagib_challenges (
  player_id  TEXT NOT NULL,
  challenge  TEXT NOT NULL,
  period     TEXT NOT NULL,
  progress   INTEGER NOT NULL DEFAULT 0,
  goal       INTEGER NOT NULL,
  claimed    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, challenge, period)
);
INSERT INTO instagib_challenges VALUES('old_one','daily:kills','20261001',3,30,0);
INSERT INTO instagib_challenges VALUES('old_one','daily:games','20261001',1,3,0);
INSERT INTO instagib_challenges VALUES('old_one','daily:headshots','20261001',2,10,0);
INSERT INTO instagib_challenges VALUES('old_one','weekly:kills','w20260928',3,200,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261001',18,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261001',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261001',4,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','weekly:headshots','w20260928',22,50,0);
INSERT INTO instagib_challenges VALUES('old_mid','weekly:kills','w20260928',99,200,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:games','20261002',3,3,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261002',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:wins','20261002',2,2,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261003',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:games','20261003',3,3,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261003',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261004',27,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261004',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261004',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:wins','20261005',2,2,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261005',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261005',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','weekly:kills','w20261005',171,200,0);
INSERT INTO instagib_challenges VALUES('old_mid','weekly:headshots','w20261005',38,50,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261006',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:games','20261006',3,3,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261006',27,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261007',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261007',27,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261007',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:wins','20261008',2,2,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261008',27,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261008',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261009',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:headshots','20261009',6,10,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:games','20261009',3,3,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261010',3,6,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:wins','20261010',2,2,1);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261010',27,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:games','20261011',1,3,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:kills','20261011',9,30,0);
INSERT INTO instagib_challenges VALUES('old_mid','daily:streak','20261011',3,6,0);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261001',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261001',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261001',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:kills','w20260928',200,200,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:wins','w20260928',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261002',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261002',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261002',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261003',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261003',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261003',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261004',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261004',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261004',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261005',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261005',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261005',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:wins','w20261005',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:headshots','w20261005',50,50,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261006',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261006',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261006',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261007',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261007',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261007',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261008',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261008',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261008',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261009',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261009',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261009',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261010',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261010',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261010',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261011',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261011',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261011',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261012',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261012',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261012',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:kills','w20261012',200,200,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:headshots','w20261012',50,50,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261013',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261013',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261013',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261014',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261014',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261014',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261015',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261015',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261015',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261016',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261016',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:streak','20261016',6,6,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261017',3,3,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261017',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261017',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261018',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261018',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261018',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261019',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261019',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261019',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:kills','w20261019',175,200,0);
INSERT INTO instagib_challenges VALUES('old_vet','weekly:headshots','w20261019',50,50,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:kills','20261020',30,30,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261020',10,10,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261020',2,2,1);
INSERT INTO instagib_challenges VALUES('old_vet','daily:wins','20261021',1,2,0);
INSERT INTO instagib_challenges VALUES('old_vet','daily:games','20261021',1,3,0);
INSERT INTO instagib_challenges VALUES('old_vet','daily:headshots','20261021',9,10,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:headshots','20261001',4,10,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261001',30,30,1);
INSERT INTO instagib_challenges VALUES('old_max','weekly:kills','w20260928',200,200,1);
INSERT INTO instagib_challenges VALUES('old_max','weekly:headshots','w20260928',22,50,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261002',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:games','20261002',3,3,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:games','20261003',3,3,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:headshots','20261003',6,10,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261003',30,30,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261004',30,30,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261004',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261005',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261005',30,30,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:headshots','20261005',6,10,0);
INSERT INTO instagib_challenges VALUES('old_max','weekly:headshots','w20261005',26,50,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261006',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:headshots','20261006',6,10,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:games','20261007',3,3,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261007',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:headshots','20261007',6,10,0);
INSERT INTO instagib_challenges VALUES('old_max','daily:games','20261008',3,3,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261008',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261008',30,30,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:streak','20261009',6,6,1);
INSERT INTO instagib_challenges VALUES('old_max','daily:kills','20261009',21,30,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:games','20261001',2,3,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:streak','20261001',3,6,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:headshots','20261001',4,10,0);
INSERT INTO instagib_challenges VALUES('old_staff','weekly:kills','w20260928',99,200,0);
INSERT INTO instagib_challenges VALUES('old_staff','weekly:headshots','w20260928',22,50,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:streak','20261002',3,6,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:headshots','20261002',6,10,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:headshots','20261003',6,10,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:streak','20261003',3,6,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:kills','20261004',27,30,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:headshots','20261004',6,10,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:games','20261005',1,3,0);
INSERT INTO instagib_challenges VALUES('old_staff','daily:headshots','20261005',2,10,0);
INSERT INTO instagib_challenges VALUES('old_staff','weekly:headshots','w20261005',2,50,0);
CREATE TABLE instagib_ranked (
  player_id  TEXT PRIMARY KEY,
  user_name  TEXT NOT NULL,
  rating     INTEGER NOT NULL DEFAULT 1000,
  peak       INTEGER NOT NULL DEFAULT 1000,
  games      INTEGER NOT NULL DEFAULT 0,
  wins       INTEGER NOT NULL DEFAULT 0,
  losses     INTEGER NOT NULL DEFAULT 0,
  streak     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO instagib_ranked VALUES('old_vet','OldVet',998,1020,2,1,1,-1,1798184290886,1798184290922);
INSERT INTO instagib_ranked VALUES('old_max','OldMax',1002,1002,2,1,1,1,1798184290886,1798184290922);
CREATE TABLE instagib_weekly_challenge (
  player_id    TEXT NOT NULL,
  week_key     TEXT NOT NULL,
  user_name    TEXT NOT NULL,
  best_kills   INTEGER NOT NULL DEFAULT 0,
  best_time_ms INTEGER NOT NULL DEFAULT 0,  -- fastest winning run (0 = never won)
  runs         INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (player_id, week_key)
);
CREATE TABLE instagib_weekly_replay (
  player_id   TEXT NOT NULL,
  week_key    TEXT NOT NULL,
  data        BLOB NOT NULL,       -- gzipped replay-codec binary
  raw_bytes   INTEGER NOT NULL,    -- uncompressed size
  duration_ms INTEGER NOT NULL,
  kills       INTEGER NOT NULL,
  won         INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (player_id, week_key)
);
CREATE TABLE instagib_codes (
  code       TEXT PRIMARY KEY,
  reward     TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  max_uses   INTEGER NOT NULL DEFAULT 0,
  uses       INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0,
  min_level  INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE instagib_code_redemptions (
  code      TEXT NOT NULL,
  player_id TEXT NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (code, player_id)
);
CREATE TABLE instagib_inbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  sender     TEXT NOT NULL DEFAULT '',
  reward     TEXT NOT NULL DEFAULT '{}',
  granted    TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  read_at    INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE instagib_wavedash_accounts (
  wavedash_id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
);
INSERT INTO sqlite_sequence VALUES('instagib_item_events',257);
INSERT INTO sqlite_sequence VALUES('instagib_market',4);
INSERT INTO sqlite_sequence VALUES('instagib_trades',4);
INSERT INTO sqlite_sequence VALUES('instagib_audit',146);
INSERT INTO sqlite_sequence VALUES('instagib_audit',137);
INSERT INTO sqlite_sequence VALUES('instagib_item_events',252);
INSERT INTO sqlite_sequence VALUES('instagib_market',2);
INSERT INTO sqlite_sequence VALUES('instagib_trades',2);
CREATE INDEX idx_instagib_stats_kills ON instagib_stats(total_kills);
CREATE INDEX idx_period_kills ON instagib_period_stats(period_key, total_kills);
CREATE INDEX idx_sessions_user ON instagib_sessions(user_id);
CREATE INDEX idx_items_owner ON instagib_items(owner_id, state);
CREATE INDEX idx_items_def ON instagib_items(def);
CREATE INDEX idx_item_events_uid ON instagib_item_events(uid, id);
CREATE INDEX idx_market_state ON instagib_market(state, price);
CREATE INDEX idx_market_seller ON instagib_market(seller_id, state);
CREATE INDEX idx_market_uid ON instagib_market(uid);
CREATE INDEX idx_trades_from ON instagib_trades(from_id, state);
CREATE INDEX idx_trades_to ON instagib_trades(to_id, state);
CREATE INDEX idx_trades_state_age ON instagib_trades(state, created_at);
CREATE INDEX idx_market_buyer ON instagib_market(buyer_id, state, sold_at);
CREATE INDEX idx_market_seller_sold ON instagib_market(seller_id, state, sold_at);
CREATE INDEX idx_market_price_hist ON instagib_market(def, quality, state, sold_at);
CREATE INDEX idx_market_def_hist ON instagib_market(def, state, sold_at);
CREATE INDEX idx_audit_ts ON instagib_audit(ts);
CREATE INDEX idx_audit_event ON instagib_audit(event, ts);
CREATE INDEX idx_feedback_ts ON instagib_feedback(ts);
CREATE INDEX idx_feedback_status ON instagib_feedback(status, id);
CREATE INDEX idx_ranked_rating ON instagib_ranked(rating);
CREATE INDEX idx_weekly_challenge ON instagib_weekly_challenge(week_key, best_kills);
CREATE INDEX idx_weekly_replay_week ON instagib_weekly_replay(week_key);
CREATE INDEX idx_inbox_player ON instagib_inbox(player_id, id);
COMMIT;
