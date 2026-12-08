import { useEffect, useState } from 'react';
import { X, CheckCircle2, Minus, Plus } from 'lucide-react';
import { usePosStore } from '../../store/usePosStore';
import useBackLayer from '../../hook/useBackLayer';
import Overlay from '../../components/ui/Overlay';
import Button from '../../components/ui/Button';

/**
 * VariantSelectionModal — di-port hampir 100% dari mamam-global. Murni
 * UI + interaksi lokal (toggle pilihan, validasi wajib/max), tidak
 * menyentuh Supabase sama sekali. Satu-satunya perubahan: `variantGroups`
 * dan `formatRupiah` diterima lewat props (dari useMenuData & AppContext
 * di PosView) alih-alih dari useAppContext() gabungan A.
 */
export default function VariantSelectionModal({ variantGroups, formatRupiah }) {
  const selectedMenuForVariant = usePosStore((state) => state.selectedMenuForVariant);
  const setSelectedMenuForVariant = usePosStore((state) => state.setSelectedMenuForVariant);
  const variantSelectedOptions = usePosStore((state) => state.variantSelectedOptions);
  const setVariantSelectedOptions = usePosStore((state) => state.setVariantSelectedOptions);
  const editingCartItemId = usePosStore((state) => state.editingCartItemId);
  const setEditingCartItemId = usePosStore((state) => state.setEditingCartItemId);
  const addToCart = usePosStore((state) => state.addToCart);
  const updateCartItemVariants = usePosStore((state) => state.updateCartItemVariants);

  // Jumlah porsi yang ditambahkan sekaligus (hanya saat menambah baru, bukan edit varian item keranjang).
  const [qty, setQty] = useState(1);
  useEffect(() => { setQty(1); }, [selectedMenuForVariant]);

  // Back = sama dengan tombol X (handleCloseModal): tutup dan reset pilihan varian.
  useBackLayer(Boolean(selectedMenuForVariant), () => {
    setSelectedMenuForVariant(null);
    setVariantSelectedOptions({});
    setEditingCartItemId(null);
  });

  if (!selectedMenuForVariant) return <Overlay open={false} />; // tetap terpasang sampai animasi keluar selesai

  const menuVariants = variantGroups.filter(vg =>
    selectedMenuForVariant.variantGroupIds.includes(vg.id)
  );

  const handleToggleOption = (groupId, optionId, maxSelection) => {
    setVariantSelectedOptions(prev => {
      const currentGroupSelections = prev[groupId] || [];
      if (currentGroupSelections.includes(optionId)) {
        return { ...prev, [groupId]: currentGroupSelections.filter(id => id !== optionId) };
      } else {
        if (maxSelection === 1) return { ...prev, [groupId]: [optionId] };
        else if (currentGroupSelections.length < maxSelection) return { ...prev, [groupId]: [...currentGroupSelections, optionId] };
        else return prev;
      }
    });
  };

  const isSelectionValid = menuVariants.every(vg => {
    if (vg.isRequired) return (variantSelectedOptions[vg.id] || []).length > 0;
    return true;
  });

  const handleCloseModal = () => {
    setSelectedMenuForVariant(null);
    setVariantSelectedOptions({});
    setEditingCartItemId(null);
  };

  const handleSave = () => {
    if (!isSelectionValid) return;
    if (editingCartItemId) {
      updateCartItemVariants(editingCartItemId, variantSelectedOptions, variantGroups);
      setEditingCartItemId(null);
      setSelectedMenuForVariant(null);
    } else {
      addToCart(selectedMenuForVariant, variantSelectedOptions, variantGroups, qty);
      setSelectedMenuForVariant(null);
      setVariantSelectedOptions({});
    }
  };

  return (
    <Overlay
      open variant="responsive" z="z-50" containerClass="items-end md:items-center justify-center" onClose={handleCloseModal}
      backdropClass="bg-black/40 backdrop-blur-sm"
      panelClass="bg-white dark:bg-slate-900 w-full md:w-[450px] rounded-t-3xl md:rounded-3xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
    >
      <>
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-white dark:bg-slate-900 sticky top-0 z-10">
          <div>
            <h3 className="font-heading font-bold text-slate-800 dark:text-slate-100 text-base leading-tight">
              {editingCartItemId ? `Edit Varian: ${selectedMenuForVariant.name}` : selectedMenuForVariant.name}
            </h3>
            <p className="text-sm font-bold text-accent-600 dark:text-accent-400">
              {formatRupiah(selectedMenuForVariant.price)}
            </p>
          </div>
          <button onClick={handleCloseModal} className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 bg-slate-50 dark:bg-slate-950/50">
          <div className="p-3 space-y-3">
          {menuVariants.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 italic text-center py-4">
              {editingCartItemId ? 'Tidak ada variasi untuk menu ini.' : 'Menu ini tidak punya variasi. Atur jumlah porsi di bawah.'}
            </p>
          )}

          {menuVariants.map(vg => {
            const currentSelections = variantSelectedOptions[vg.id] || [];
            const isMaxReached = currentSelections.length >= vg.maxSelection;
            return (
              <div key={vg.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-sm animate-in fade-in duration-300">
                <div className="bg-slate-50 dark:bg-slate-950 px-3 py-2 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
                  <div>
                    <h4 className="font-heading font-bold text-slate-800 dark:text-slate-100 text-sm">{vg.name}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Pilih maksimal {vg.maxSelection}</p>
                  </div>
                  {vg.isRequired
                    ? <span className="text-xs font-bold bg-accent-100 dark:bg-accent-500/15 text-accent-600 dark:text-accent-400 px-2 py-1 rounded-md uppercase tracking-wider">Wajib</span>
                    : <span className="text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-1 rounded-md uppercase tracking-wider">Opsional</span>
                  }
                </div>
                <div className="p-1">
                  {vg.options.map(opt => {
                    const isSelected = currentSelections.includes(opt.id);
                    const isDisabled = !isSelected && isMaxReached;
                    return (
                      <label key={opt.id}
                        className={`flex items-center justify-between px-2.5 py-1.5 min-h-[42px] rounded-xl cursor-pointer transition-colors duration-200
                          ${isSelected ? 'bg-accent-50 dark:bg-accent-500/10 border border-orange-200 dark:border-orange-500/30 shadow-sm' : 'hover:bg-slate-50 dark:hover:bg-slate-950 border border-transparent'}
                          ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${isSelected ? 'bg-accent-600 dark:bg-accent-500 border-orange-600 dark:border-orange-500' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'}`}>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-white animate-in zoom-in" />}
                          </div>
                          <span className={`font-semibold text-sm ${isSelected ? 'text-accent-600 dark:text-accent-400' : 'text-slate-700 dark:text-slate-200'}`}>{opt.name}</span>
                        </div>
                        <span className="text-sm font-bold text-slate-500 dark:text-slate-400">
                          {opt.extraPrice > 0 ? `+${formatRupiah(opt.extraPrice)}` : 'Gratis'}
                        </span>
                        <input type="checkbox" className="hidden" checked={isSelected} disabled={isDisabled}
                          onChange={() => handleToggleOption(vg.id, opt.id, vg.maxSelection)} />
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
          </div>
          {/* Footer melayang tanpa latar (permintaan pemilik 9 Des 2026): stepper porsi di kiri, tombol di kanan, menempel di bawah area gulir. */}
          <div className="sticky bottom-0 px-3 pb-3 mt-1 flex items-stretch gap-2 pointer-events-none">
            {!editingCartItemId && (
              <div className="pointer-events-auto shrink-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-1.5 flex items-center gap-1 shadow-lg shadow-slate-900/10 dark:shadow-black/30" data-testid="variant-qty">
                <button type="button" aria-label="Kurangi porsi" disabled={qty <= 1} onClick={() => setQty(q => Math.max(1, q - 1))}
                  className="w-[42px] h-[42px] rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 active:scale-90 transition-all disabled:opacity-40">
                  <Minus className="w-5 h-5" />
                </button>
                <span className="w-[30px] text-center font-heading font-bold text-lg text-slate-800 dark:text-slate-100 tabular-nums">{qty}</span>
                <button type="button" aria-label="Tambah porsi" onClick={() => setQty(q => Math.min(99, q + 1))}
                  className="w-[42px] h-[42px] rounded-full flex items-center justify-center bg-accent-600 dark:bg-accent-500 text-white active:scale-90 transition-all">
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            )}
            {/* Alas putih solid di belakang tombol: tombol nonaktif (Lengkapi Pilihan Wajib) semi-transparan, tanpa alas isi sheet tembus. */}
            <div className="pointer-events-auto flex-1 min-w-0 flex bg-white dark:bg-slate-900 rounded-2xl">
              <Button size="full" className="!w-full px-2 leading-tight" onClick={handleSave} disabled={!isSelectionValid}>
                {editingCartItemId ? 'Simpan Perubahan Varian' : (isSelectionValid ? (qty > 1 ? `Tambah ${qty} ke Keranjang` : 'Tambah ke Keranjang') : 'Lengkapi Pilihan Wajib')}
              </Button>
            </div>
          </div>
        </div>
      </>
    </Overlay>
  );
}
