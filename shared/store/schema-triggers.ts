// test/schema-source.test.ts が、2 つの DB の trigger が同じかを確かめる。
// 2 つの DB は、migration を全部適用した DB と、schema.ts から作った DB に TRIGGERS を適用した DB。

export const SEQ_TAKEN = "items_seq_taken: seq is already used in the session";

// seq を item_kind ごとに振っていた頃の items には、session_id と seq が同じで item_kind が違う行がある。
// なので (session_id, seq) の UNIQUE 制約は張れず、trigger で INSERT する行だけを確かめる。
// seq は INSERT の後に変えないので、UPDATE には trigger を張らない。
export const TRIGGERS = [
  `CREATE TRIGGER items_seq_taken BEFORE INSERT ON items
WHEN EXISTS (SELECT 1 FROM items WHERE session_id = NEW.session_id AND seq = NEW.seq)
BEGIN
  SELECT RAISE(ABORT, '${SEQ_TAKEN}');
END`,
];
