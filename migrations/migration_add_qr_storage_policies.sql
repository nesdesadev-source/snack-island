-- Follow-up: QR storage policies
-- Date: 2026-12-31
-- The first QR migration created the buckets but not the storage.objects policies,
-- so Change GCash QR Save failed with a row-level security error.

DROP POLICY IF EXISTS "shop gcash qr public read" ON storage.objects;
CREATE POLICY "shop gcash qr public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'shop-gcash-qr');

DROP POLICY IF EXISTS "shop gcash qr admin insert" ON storage.objects;
CREATE POLICY "shop gcash qr admin insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  );

DROP POLICY IF EXISTS "shop gcash qr admin update" ON storage.objects;
CREATE POLICY "shop gcash qr admin update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  )
  WITH CHECK (
    bucket_id = 'shop-gcash-qr'
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p."roleId" = 0)
  );

DROP POLICY IF EXISTS "qr payment proofs upload" ON storage.objects;
CREATE POLICY "qr payment proofs upload"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'qr-payment-proofs');

DROP POLICY IF EXISTS "qr payment proofs update" ON storage.objects;
CREATE POLICY "qr payment proofs update"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'qr-payment-proofs')
  WITH CHECK (bucket_id = 'qr-payment-proofs');

DROP POLICY IF EXISTS "qr payment proofs staff read" ON storage.objects;
CREATE POLICY "qr payment proofs staff read"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'qr-payment-proofs');
