# ADR 0003: Consume approved central brand assets

Date: 2026-11-30. Status: M0 development asset policy.

The existing [EX brand repository](https://github.com/xzcode/ex-brand)
locks the owner's chosen visual direction. Its
[brand rules](https://github.com/xzcode/ex-brand/blob/master/BRAND_LOCK.md)
and [new-product template policy](https://github.com/xzcode/ex-brand/blob/master/approved/v1.0/templates/NEW_PRODUCT.md)
require the exact shared master mark and an approved, pinned asset release.

Inspection found no approved EX Design product icon release. Archived candidates
are explicitly not the approved production source. A new independently drawn or
generated EX badge must not be substituted.

M0 therefore uses plain product-name text in the workbench and a neutral slate
packaging icon documented in `apps/desktop/src-tauri/icons/README.md`. These are
development identifiers, not a new EX brand design. Replace the packaging asset
only when the central EX Design icon release is approved, retaining its original
geometry, palette, mark and provenance. Brand creation/review is a separate task.

## 2026-11-30 update

The exact reviewed EX Design icon is now imported from central commit 70ac6162242840d73bb19b1e3a26ebf819d4293f. The packaging icon, README and workbench use the pinned asset. Historical M0 placeholder policy above describes the earlier stage only.
