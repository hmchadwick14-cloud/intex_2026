// Covers project migration classification, data preservation, and rollback on ambiguity.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

test('project migration preserves classified data and rejects ambiguous data', { skip: process.env.RUN_DB_TESTS !== '1' }, async () => {
  assert.equal(process.env.PGDATABASE || 'srca_test', 'srca_test');
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST || 'localhost'));
  assert.equal(process.env.PGPORT || '5432', '5432');
  const db = require('../services/database');
  const script = fs.readFileSync(path.join(__dirname, '..', 'migrations', '003_split_projects_and_businesses.sql'), 'utf8');

  async function runMigration(mapping, verify, expectedError = /Classify every legacy project/) {
    const schema = `migration_test_${crypto.randomBytes(8).toString('hex')}`;
    const rollback = new Error('test rollback');
    await assert.rejects(db.transaction(async trx => {
      await trx.raw(`CREATE SCHEMA "${schema}"; SET LOCAL search_path = "${schema}", pg_catalog;
        CREATE TABLE pillar (pillarid integer PRIMARY KEY);
        CREATE TABLE user_account (accountid integer PRIMARY KEY);
        CREATE TABLE project_business (
          projectbusinessid integer PRIMARY KEY, pillarid integer, entitytype varchar(255) NOT NULL,
          entityname varchar(255) NOT NULL, entitydescription text NOT NULL,
          createdat timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, publication_status varchar(20) NOT NULL DEFAULT 'published',
          image_url text, image_alt_text text
        );
        CREATE TABLE project_business_contact (
          project_business_contact_id integer PRIMARY KEY, project_business_id integer NOT NULL REFERENCES project_business,
          account_id integer NOT NULL REFERENCES user_account, relationship_type varchar(30) NOT NULL, created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE project_application (
          applicationid integer PRIMARY KEY, projectbusinessid integer NOT NULL,
          CONSTRAINT project_application_projectbusinessid_fkey FOREIGN KEY(projectbusinessid) REFERENCES project_business
        );
        CREATE TABLE task (
          taskid integer PRIMARY KEY, projectbusinessid integer NOT NULL,
          CONSTRAINT task_projectbusinessid_fkey FOREIGN KEY(projectbusinessid) REFERENCES project_business
        );
        CREATE INDEX idx_task_projectbusinessid ON task(projectbusinessid);
        CREATE TABLE field_entry (
          entryid integer PRIMARY KEY, projectbusinessid integer NOT NULL,
          CONSTRAINT field_entry_projectbusinessid_fkey FOREIGN KEY(projectbusinessid) REFERENCES project_business
        );
        CREATE INDEX idx_field_entry_projectbusinessid ON field_entry(projectbusinessid);
        CREATE TABLE project_update (
          project_update_id integer PRIMARY KEY, project_business_id integer NOT NULL, application_id integer REFERENCES project_application,
          CONSTRAINT project_update_project_business_id_fkey FOREIGN KEY(project_business_id) REFERENCES project_business
        );
        INSERT INTO pillar VALUES (1);
        INSERT INTO user_account VALUES (7);
        INSERT INTO project_business(projectbusinessid, pillarid, entitytype, entityname, entitydescription) VALUES
          (11, 1, 'project', 'University', 'University details'),
          (12, 1, 'project', 'Field', 'Field details'),
          (13, NULL, 'business', 'Business', 'Business details');
        INSERT INTO project_business_contact(project_business_contact_id, project_business_id, account_id, relationship_type) VALUES
          (21, 11, 7, 'partner'), (22, 13, 7, 'field worker');
        INSERT INTO project_application VALUES (31, 11);
        INSERT INTO task VALUES (41, 12);
        INSERT INTO field_entry VALUES (51, 12);
        INSERT INTO project_update VALUES (61, 11, 31);`);
      const sql = script.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '')
        .replace('SET LOCAL search_path = public, pg_catalog;', `SET LOCAL search_path = "${schema}", pg_catalog;`)
        .replaceAll('SET search_path = pg_catalog, public, pg_temp', `SET search_path = pg_catalog, "${schema}", pg_temp`)
        .replace('-- INSERT INTO project_type_mapping VALUES (123, \'university\'), (456, \'field\');', mapping);
      await trx.raw(sql);
      await trx.raw('SET CONSTRAINTS ALL IMMEDIATE');
      if (verify) await verify(trx);
      throw rollback;
    }), error => verify ? error === rollback : expectedError.test(error.message));
  }

  try {
    await runMigration('', null);
    await runMigration("INSERT INTO project_type_mapping VALUES (11, 'field'), (12, 'university');", null,
      /Every existing application must reference a university project/);
    await runMigration("INSERT INTO project_type_mapping VALUES (11, 'university'), (12, 'field');", async trx => {
      assert.deepEqual((await trx('project').orderBy('project_id').select('project_id', 'project_type')).map(row => [row.project_id, row.project_type]), [[11, 'university'], [12, 'field']]);
      assert.equal((await trx('business').where('business_id', 13).first()).description, 'Business details');
      assert.equal((await trx('project_application').where('applicationid', 31).first()).university_project_id, 11);
      assert.equal((await trx('task').where('taskid', 41).first()).field_project_id, 12);
      assert.equal((await trx('field_entry').where('entryid', 51).first()).field_project_id, 12);
      assert.equal((await trx('project_update').where('project_update_id', 61).first()).project_id, 11);
      assert.equal((await trx('project_contact').where('project_contact_id', 21).first()).project_id, 11);
      assert.equal((await trx('business_contact').where('business_contact_id', 22).first()).business_id, 13);
      assert.equal((await trx.raw("SELECT nextval(pg_get_serial_sequence('project', 'project_id')) AS id")).rows[0].id, '13');
    });
  } finally {
    await db.destroy();
  }
});
