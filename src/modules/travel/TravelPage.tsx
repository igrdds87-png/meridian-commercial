import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Car,
  Check,
  Copy,
  Edit3,
  MapPin,
  Plane,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Dialog } from '../../components/Dialog';
import { deleteTrip, saveTrip } from '../../database/repositories';
import type {
  Trip,
  TripActivity,
  TripActivityCategory,
  TripBudgetMove,
  TripDay,
  TripExtraExpense,
  TripPackingCategory,
  TripPackingItem,
  TripReservation,
} from '../../database/types';
import { formatCurrency, parseCurrencyInput } from '../finance/financeEngine';
import { formatBrDate, getTodayStr } from '../../utils/dates';

type TravelSubTab = 'home' | 'roteiro' | 'despesas' | 'mala';

const ACTIVITY_CATEGORIES: TripActivityCategory[] = [
  'Transporte',
  'Hotel',
  'Restaurante',
  'Passeio',
  'Compras',
];

const PACKING_CATEGORIES: TripPackingCategory[] = [
  'Documentos',
  'Eletrônicos',
  'Roupas',
  'Higiene',
  'Saúde',
];

const BASIC_PACKING_PRESET: Array<{ label: string; category: TripPackingCategory }> = [
  { label: 'RG / CNH / Passaporte', category: 'Documentos' },
  { label: 'Cartões e dinheiro', category: 'Documentos' },
  { label: 'Comprovantes / reservas offline', category: 'Documentos' },
  { label: 'Celular + carregador', category: 'Eletrônicos' },
  { label: 'Power bank', category: 'Eletrônicos' },
  { label: 'Fones de ouvido', category: 'Eletrônicos' },
  { label: 'Mudas de roupa e peças íntimas', category: 'Roupas' },
  { label: 'Calçado confortável', category: 'Roupas' },
  { label: 'Escova e pasta de dente', category: 'Higiene' },
  { label: 'Desodorante e protetor solar', category: 'Higiene' },
  { label: 'Remédios de uso contínuo / analgésico', category: 'Saúde' },
];

function buildMapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function buildUberUrl(address: string, nickname?: string): string {
  const addr = encodeURIComponent(address);
  const nick = encodeURIComponent(nickname || address);
  return `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=${addr}&dropoff[nickname]=${nick}`;
}

function extractActivityNumericCost(act: TripActivity): number {
  if (typeof act.numericCost === 'number' && Number.isFinite(act.numericCost) && act.numericCost > 0) {
    return act.numericCost;
  }
  if (!act.estimatedCost) return 0;
  const match = act.estimatedCost.match(/\d[\d.,]*/);
  return match ? parseCurrencyInput(match[0]) : 0;
}

function buildDaysBetween(startIso?: string, endIso?: string, existingDays: TripDay[] = []): TripDay[] {
  if (!startIso || !/^\d{4}-\d{2}-\d{2}$/.test(startIso)) {
    return existingDays.length > 0
      ? existingDays
      : [
          {
            id: 'day-1',
            dayNumber: 1,
            title: 'Dia 1',
            date: '',
            subtitle: 'Roteiro do dia',
            activities: [],
          },
        ];
  }

  const endValid = endIso && /^\d{4}-\d{2}-\d{2}$/.test(endIso) && endIso >= startIso ? endIso : startIso;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endValid.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const diffDays = Math.min(45, Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000)));

  const existingByDate = new Map(existingDays.filter((d) => d.date).map((d) => [d.date, d]));
  const usedPrev = new Set<TripDay>();
  const usedIds = new Set<string>();
  const result: TripDay[] = [];

  for (let i = 0; i <= diffDays; i += 1) {
    const dt = new Date(sy, sm - 1, sd + i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const byDate = existingByDate.get(iso);
    const byIndex = existingDays[i];
    const prev =
      byDate && !usedPrev.has(byDate)
        ? byDate
        : byIndex && !byIndex.date && !usedPrev.has(byIndex)
          ? byIndex
          : undefined;
    if (prev) usedPrev.add(prev);

    let dayId = prev?.id || `day-${iso}`;
    if (usedIds.has(dayId)) {
      dayId = `day-${iso}-${i + 1}`;
    }
    usedIds.add(dayId);

    result.push({
      id: dayId,
      dayNumber: i + 1,
      title: `Dia ${i + 1} · ${formatBrDate(iso)}`,
      date: iso,
      subtitle: prev?.subtitle || 'Roteiro do dia',
      activities: prev?.activities ? [...prev.activities] : [],
    });
  }

  return result;
}

function computeCountdown(departureDate?: string, returnDate?: string): string {
  if (!departureDate || !/^\d{4}-\d{2}-\d{2}$/.test(departureDate)) {
    return 'Defina as datas da viagem';
  }
  const today = getTodayStr();
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const todayMs = toUtc(today);
  const depMs = toUtc(departureDate);
  const retMs =
    returnDate && /^\d{4}-\d{2}-\d{2}$/.test(returnDate) && returnDate >= departureDate
      ? toUtc(returnDate)
      : depMs;

  if (todayMs < depMs) {
    const days = Math.round((depMs - todayMs) / 86400000);
    return days === 1 ? 'Falta 1 dia' : `Faltam ${days} dias`;
  }
  if (todayMs <= retMs) {
    const currentDay = Math.round((todayMs - depMs) / 86400000) + 1;
    const totalDays = Math.round((retMs - depMs) / 86400000) + 1;
    return `Em viagem · Dia ${currentDay} de ${totalDays}`;
  }
  return 'Viagem concluída';
}

function createBlankTrip(title = 'Minha Viagem'): Trip {
  return {
    id: `trip-${Date.now()}`,
    title,
    dateRange: 'Em planejamento',
    quickNotes: '',
    origin: '',
    destination: '',
    departureDate: '',
    departureTime: '',
    returnDate: '',
    returnTime: '',
    transportCompany: '',
    bookingCode: '',
    budget: 0,
    travelers: 1,
    packingList: [],
    reservations: [],
    extraExpenses: [],
    days: [
      {
        id: 'day-1',
        dayNumber: 1,
        title: 'Dia 1',
        date: '',
        subtitle: 'Roteiro do dia',
        activities: [],
      },
    ],
    updatedAt: Date.now(),
  };
}

export function TravelPage() {
  const { data, refreshData, showToast } = useApp();
  const trips = data.trips || [];

  const [selectedTripId, setSelectedTripId] = useState<string>(() => trips[0]?.id || '');
  const [activeTab, setActiveTab] = useState<TravelSubTab>('home');

  const activeTrip: Trip = useMemo(() => {
    if (trips.length === 0) return createBlankTrip();
    return trips.find((t) => t.id === selectedTripId) || trips[0];
  }, [trips, selectedTripId]);

  const isPersisted = trips.some((t) => t.id === activeTrip.id);

  const [selectedDayId, setSelectedDayId] = useState<string>(activeTrip.days[0]?.id || 'day-1');

  useEffect(() => {
    if (trips.length > 0 && !trips.some((t) => t.id === selectedTripId)) {
      setSelectedTripId(trips[0].id);
    }
  }, [trips, selectedTripId]);

  useEffect(() => {
    if (!activeTrip.days.some((d) => d.id === selectedDayId) && activeTrip.days[0]) {
      setSelectedDayId(activeTrip.days[0].id);
    }
  }, [activeTrip.days, selectedDayId]);

  // Modal: Criar / Editar Viagem
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTripMode, setEditingTripMode] = useState<'create' | 'edit'>('edit');
  const [tripForm, setTripForm] = useState({
    title: '',
    origin: '',
    destination: '',
    departureDate: '',
    departureTime: '',
    returnDate: '',
    returnTime: '',
    transportCompany: '',
    bookingCode: '',
    budget: '',
    travelers: '1',
  });

  // Modal: Item do Roteiro + Nominatim (OpenStreetMap gratuito)
  const [actModalOpen, setActModalOpen] = useState(false);
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [actForm, setActForm] = useState({
    title: '',
    address: '',
    timeRange: '',
    category: 'Passeio' as TripActivityCategory,
    cost: '',
    notes: '',
  });
  const [addressSuggestions, setAddressSuggestions] = useState<string[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const nominatimTimerRef = useRef<number | null>(null);

  const [originSuggestions, setOriginSuggestions] = useState<string[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<string[]>([]);
  const originTimerRef = useRef<number | null>(null);
  const destTimerRef = useRef<number | null>(null);

  const handleCitySearch = (field: 'origin' | 'destination', val: string) => {
    setTripForm((p) => ({ ...p, [field]: val }));
    const timerRef = field === 'origin' ? originTimerRef : destTimerRef;
    const setSug = field === 'origin' ? setOriginSuggestions : setDestSuggestions;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const q = val.trim();
    if (q.length < 3) {
      setSug([]);
      return;
    }
    timerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) throw new Error('offline');
        const list = (await res.json()) as Array<{ display_name?: string }>;
        setSug(list.map((i) => String(i.display_name || '')).filter(Boolean));
      } catch {
        setSug([]);
      }
    }, 500);
  };

  // Mala & Reservas
  const [newPackLabel, setNewPackLabel] = useState('');
  const [newPackCategory, setNewPackCategory] = useState<TripPackingCategory>('Roupas');

  const [resModalOpen, setResModalOpen] = useState(false);
  const [resForm, setResForm] = useState({
    title: '',
    code: '',
    dateTime: '',
    address: '',
    notes: '',
  });

  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [moveMode, setMoveMode] = useState<'add' | 'remove' | null>(null);
  const [moveAmount, setMoveAmount] = useState('');
  const [moveNote, setMoveNote] = useState('');

  const persistTrip = async (next: Trip, toastMsg?: string) => {
    await saveTrip({ ...next, updatedAt: Date.now() });
    setSelectedTripId(next.id);
    await refreshData();
    if (toastMsg) showToast(toastMsg, 'success');
  };

  const copyText = async (text: string, label = 'Código copiado.') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(label, 'success');
    } catch {
      showToast('Não foi possível copiar automaticamente.', 'warning');
    }
  };

  /* ==================== VIAGEM: CRIAR / EDITAR / EXCLUIR ==================== */
  const openTripModal = (mode: 'create' | 'edit') => {
    setEditingTripMode(mode);
    if (mode === 'create') {
      setTripForm({
        title: '',
        origin: '',
        destination: '',
        departureDate: '',
        departureTime: '',
        returnDate: '',
        returnTime: '',
        transportCompany: '',
        bookingCode: '',
        budget: '',
        travelers: '1',
      });
    } else {
      setTripForm({
        title: activeTrip.title || '',
        origin: activeTrip.origin || '',
        destination: activeTrip.destination || '',
        departureDate: activeTrip.departureDate || '',
        departureTime: activeTrip.departureTime || '',
        returnDate: activeTrip.returnDate || '',
        returnTime: activeTrip.returnTime || '',
        transportCompany: activeTrip.transportCompany || '',
        bookingCode: activeTrip.bookingCode || '',
        budget: activeTrip.budget ? String(activeTrip.budget).replace('.', ',') : '',
        travelers: String(activeTrip.travelers || 1),
      });
    }
    setTripModalOpen(true);
  };

  const handleSaveTripForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = tripForm.title.trim() || tripForm.destination.trim() || 'Minha Viagem';
    const depDate = tripForm.departureDate.trim();
    const retDate = tripForm.returnDate.trim();
    const dateRange =
      depDate && retDate
        ? `${formatBrDate(depDate)} a ${formatBrDate(retDate)}`
        : depDate
          ? formatBrDate(depDate)
          : 'Em planejamento';

    const base = editingTripMode === 'create' ? createBlankTrip(title) : activeTrip;
    const nextDays = buildDaysBetween(depDate, retDate, base.days);

    const nextTrip: Trip = {
      ...base,
      title,
      dateRange,
      origin: tripForm.origin.trim(),
      destination: tripForm.destination.trim(),
      departureDate: depDate,
      departureTime: tripForm.departureTime.trim(),
      returnDate: retDate,
      returnTime: tripForm.returnTime.trim(),
      transportCompany: tripForm.transportCompany.trim(),
      bookingCode: tripForm.bookingCode.trim().toUpperCase(),
      budget: parseCurrencyInput(tripForm.budget),
      travelers: Math.max(1, parseInt(tripForm.travelers, 10) || 1),
      days: nextDays,
      updatedAt: Date.now(),
    };

    await persistTrip(
      nextTrip,
      editingTripMode === 'create' ? 'Nova viagem criada.' : 'Dados da viagem salvos.'
    );
    setTripModalOpen(false);
  };

  const handleDeleteCurrentTrip = async () => {
    if (!isPersisted) return;
    await deleteTrip(activeTrip.id);
    await refreshData();
    showToast('Viagem removida.', 'info');
  };

  /* ==================== ROTEIRO: NOMINATIM + CRUD ==================== */
  const handleAddressChange = (val: string) => {
    setActForm((prev) => ({ ...prev, address: val }));
    if (nominatimTimerRef.current) window.clearTimeout(nominatimTimerRef.current);
    const q = val.trim();
    if (q.length < 4) {
      setAddressSuggestions([]);
      setSearchingAddress(false);
      return;
    }
    setSearchingAddress(true);
    nominatimTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) throw new Error('offline');
        const list = (await res.json()) as Array<{ display_name?: string }>;
        setAddressSuggestions(
          list.map((item) => String(item.display_name || '')).filter(Boolean)
        );
      } catch {
        setAddressSuggestions([]);
      } finally {
        setSearchingAddress(false);
      }
    }, 500);
  };

  const currentDay: TripDay | undefined = useMemo(
    () => activeTrip.days.find((d) => d.id === selectedDayId) || activeTrip.days[0],
    [activeTrip.days, selectedDayId]
  );

  const sortedActivities = useMemo(
    () => [...(currentDay?.activities || [])].sort((a, b) => a.order - b.order),
    [currentDay]
  );

  const openActivityModal = (act?: TripActivity) => {
    setAddressSuggestions([]);
    if (act) {
      setEditingActId(act.id);
      const num = extractActivityNumericCost(act);
      setActForm({
        title: act.title || '',
        address: act.address || '',
        timeRange: act.timeRange || '',
        category: act.category || 'Passeio',
        cost: num > 0 ? String(num).replace('.', ',') : '',
        notes: act.notes || '',
      });
    } else {
      setEditingActId(null);
      setActForm({
        title: '',
        address: '',
        timeRange: '',
        category: 'Passeio',
        cost: '',
        notes: '',
      });
    }
    setActModalOpen(true);
  };

  const updateDayActivities = async (
    dayId: string,
    updater: (acts: TripActivity[]) => TripActivity[],
    toastMsg?: string
  ) => {
    const nextTrip: Trip = {
      ...activeTrip,
      days: activeTrip.days.map((d) =>
        d.id === dayId
          ? {
              ...d,
              activities: updater([...d.activities]).map((a, idx) => ({ ...a, order: idx })),
            }
          : d
      ),
    };
    await persistTrip(nextTrip, toastMsg);
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDay || !actForm.title.trim()) return;
    const numCost = parseCurrencyInput(actForm.cost);
    const estCostStr = numCost > 0 ? formatCurrency(numCost) : '';

    if (editingActId) {
      await updateDayActivities(
        currentDay.id,
        (acts) =>
          acts.map((a) =>
            a.id === editingActId
              ? {
                  ...a,
                  title: actForm.title.trim(),
                  address: actForm.address.trim(),
                  timeRange: actForm.timeRange.trim() || 'Horário livre',
                  category: actForm.category,
                  numericCost: numCost,
                  estimatedCost: estCostStr,
                  notes: actForm.notes.trim(),
                }
              : a
          ),
        'Item do roteiro atualizado.'
      );
    } else {
      const novo: TripActivity = {
        id: `act-${Date.now()}`,
        title: actForm.title.trim(),
        address: actForm.address.trim(),
        timeRange: actForm.timeRange.trim() || 'Horário livre',
        category: actForm.category,
        numericCost: numCost,
        estimatedCost: estCostStr,
        notes: actForm.notes.trim(),
        completed: false,
        order: currentDay.activities.length,
      };
      await updateDayActivities(currentDay.id, (acts) => [...acts, novo], 'Item adicionado ao roteiro.');
    }
    setActModalOpen(false);
  };

  const handleAddExtraDay = async () => {
    const nextNum = activeTrip.days.length + 1;
    const newDay: TripDay = {
      id: `day-${Date.now()}`,
      dayNumber: nextNum,
      title: `Dia ${nextNum}`,
      date: '',
      subtitle: 'Dia extra',
      activities: [],
    };
    await persistTrip({ ...activeTrip, days: [...activeTrip.days, newDay] }, `Dia ${nextNum} adicionado.`);
    setSelectedDayId(newDay.id);
  };

  /* ==================== MALA, RESERVAS & GASTOS EXTRAS ==================== */
  const packingList = activeTrip.packingList || [];
  const reservations = activeTrip.reservations || [];
  const extraExpenses = activeTrip.extraExpenses || [];

  const handleGenerateBasicPacking = async () => {
    const existingLower = new Set(packingList.map((i) => i.label.toLowerCase()));
    const added: TripPackingItem[] = BASIC_PACKING_PRESET.filter(
      (p) => !existingLower.has(p.label.toLowerCase())
    ).map((p, idx) => ({
      id: `pack-${Date.now()}-${idx}`,
      label: p.label,
      category: p.category,
      checked: false,
    }));
    if (added.length === 0) {
      showToast('A lista básica já está preenchida.', 'info');
      return;
    }
    await persistTrip(
      { ...activeTrip, packingList: [...packingList, ...added] },
      `${added.length} itens básicos adicionados à mala.`
    );
  };

  const handleAddPackingItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPackLabel.trim();
    if (!label) return;
    const item: TripPackingItem = {
      id: `pack-${Date.now()}`,
      label,
      category: newPackCategory,
      checked: false,
    };
    setNewPackLabel('');
    await persistTrip({ ...activeTrip, packingList: [...packingList, item] });
  };

  const handleTogglePacking = async (id: string) => {
    const next = packingList.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i));
    await persistTrip({ ...activeTrip, packingList: next });
  };

  const handleDeletePacking = async (id: string) => {
    await persistTrip({ ...activeTrip, packingList: packingList.filter((i) => i.id !== id) });
  };

  const handleSaveReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resForm.title.trim()) return;
    const item: TripReservation = {
      id: `res-${Date.now()}`,
      title: resForm.title.trim(),
      code: resForm.code.trim().toUpperCase(),
      dateTime: resForm.dateTime.trim(),
      address: resForm.address.trim(),
      notes: resForm.notes.trim(),
    };
    setResForm({ title: '', code: '', dateTime: '', address: '', notes: '' });
    setResModalOpen(false);
    await persistTrip({ ...activeTrip, reservations: [item, ...reservations] }, 'Reserva salva offline.');
  };

  const handleDeleteReservation = async (id: string) => {
    await persistTrip(
      { ...activeTrip, reservations: reservations.filter((r) => r.id !== id) },
      'Reserva removida.'
    );
  };

  const handleAddExtraExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = expTitle.trim();
    const amount = parseCurrencyInput(expAmount);
    if (!title || amount <= 0) return;
    const item: TripExtraExpense = { id: `texp-${Date.now()}`, title, amount, date: getTodayStr() };
    setExpTitle('');
    setExpAmount('');
    await persistTrip(
      { ...activeTrip, extraExpenses: [item, ...extraExpenses] },
      'Gasto adicionado ao orçamento.'
    );
  };

  const handleDeleteExtraExpense = async (id: string) => {
    await persistTrip({
      ...activeTrip,
      extraExpenses: extraExpenses.filter((x) => x.id !== id),
    });
  };

  const handleCashMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveMode) return;
    const amount = Math.round(parseCurrencyInput(moveAmount) * 100) / 100;
    if (!(amount > 0)) {
      showToast('Informe um valor maior que zero.', 'warning');
      return;
    }
    const current = Number(activeTrip.savedAmount) || 0;
    if (moveMode === 'remove' && amount > current) {
      showToast(`Você só tem ${formatCurrency(current)} guardado para retirar.`, 'warning');
      return;
    }
    const next = Math.round((moveMode === 'add' ? current + amount : current - amount) * 100) / 100;
    const move: TripBudgetMove = {
      id: `tmove-${Date.now()}`,
      type: moveMode,
      amount,
      note: moveNote.trim() || undefined,
      date: getTodayStr(),
    };
    const done = moveMode === 'add' ? 'adicionado ao' : 'retirado do';
    setMoveMode(null);
    setMoveAmount('');
    setMoveNote('');
    await persistTrip(
      { ...activeTrip, savedAmount: next, cashMoves: [move, ...(activeTrip.cashMoves || [])] },
      `${formatCurrency(amount)} ${done} dinheiro da viagem. Agora você tem ${formatCurrency(next)}.`
    );
  };

  // Correção da 2.4.0: o botão mexia no orçamento por engano. Devolve o orçamento e passa o valor para "dinheiro que temos".
  const legacyMoves = activeTrip.budgetMoves;
  useEffect(() => {
    if (!legacyMoves || legacyMoves.length === 0) return;
    const net = legacyMoves.reduce((acc, m) => acc + (m.type === 'add' ? m.amount : -m.amount), 0);
    const fixedBudget = Math.max(0, Math.round(((Number(activeTrip.budget) || 0) - net) * 100) / 100);
    const { budgetMoves: _old, ...rest } = activeTrip;
    void _old;
    void saveTrip({
      ...rest,
      budget: fixedBudget,
      savedAmount: Math.max(0, Math.round(((Number(activeTrip.savedAmount) || 0) + net) * 100) / 100),
      cashMoves: [...(activeTrip.cashMoves || []), ...legacyMoves],
      updatedAt: Date.now(),
    }).then(() => refreshData());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrip.id, legacyMoves?.length]);

  /* ==================== CÁLCULOS HOME ==================== */
  const countdownText = useMemo(
    () => computeCountdown(activeTrip.departureDate, activeTrip.returnDate),
    [activeTrip.departureDate, activeTrip.returnDate]
  );

  const itinerarySpent = useMemo(() => {
    let total = 0;
    for (const d of activeTrip.days) {
      for (const a of d.activities) {
        total += extractActivityNumericCost(a);
      }
    }
    return Math.round(total * 100) / 100;
  }, [activeTrip.days]);

  const extraSpent = useMemo(
    () => Math.round(extraExpenses.reduce((acc, x) => acc + (Number(x.amount) || 0), 0) * 100) / 100,
    [extraExpenses]
  );

  const totalSpent = Math.round((itinerarySpent + extraSpent) * 100) / 100;
  const budget = Number(activeTrip.budget) || 0;
  const travelers = Math.max(1, Number(activeTrip.travelers) || 1);
  const budgetPct = budget > 0 ? Math.min(100, Math.round((totalSpent / budget) * 100)) : 0;
  const budgetBalance = Math.round((budget - totalSpent) * 100) / 100;
  const savedAmount = Number(activeTrip.savedAmount) || 0;
  const cashBalance = Math.round((savedAmount - totalSpent) * 100) / 100;
  const cashMissing = Math.round((budget - savedAmount) * 100) / 100;
  const expenseItems = useMemo(() => {
    const items: Array<{ id: string; title: string; sub: string; amount: number; extraId?: string }> = [];
    for (const d of activeTrip.days) {
      for (const a of d.activities) {
        const amount = extractActivityNumericCost(a);
        if (amount > 0) {
          const dayName = d.title && d.title !== `Dia ${d.dayNumber}` ? ` · ${d.title}` : '';
          items.push({ id: `act-${a.id}`, title: a.title, sub: `Roteiro · Dia ${d.dayNumber}${dayName}`, amount });
        }
      }
    }
    for (const x of extraExpenses) {
      const amount = Number(x.amount) || 0;
      if (amount > 0) {
        items.push({ id: x.id, title: x.title, sub: `Gasto extra${x.date ? ' · ' + formatBrDate(x.date) : ''}`, amount, extraId: x.id });
      }
    }
    return items.sort((a, b) => b.amount - a.amount);
  }, [activeTrip.days, extraExpenses]);

  const nextPendingActivity = useMemo(() => {
    for (const d of activeTrip.days) {
      const pending = [...d.activities]
        .sort((a, b) => a.order - b.order)
        .find((a) => !a.completed);
      if (pending) return { day: d, activity: pending };
    }
    return null;
  }, [activeTrip.days]);

  const packingCheckedCount = packingList.filter((i) => i.checked).length;
  const packingPct =
    packingList.length > 0 ? Math.round((packingCheckedCount / packingList.length) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Cabeçalho + Seletor de múltiplas viagens */}
      <div className="module-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="module-title">Viagem</h1>
          <p className="module-subtitle">
            {activeTrip.title} · {activeTrip.dateRange}
          </p>
        </div>

        <div className="module-actions">
          {trips.length > 1 && (
            <select
              className="input"
              aria-label="Selecionar viagem"
              value={activeTrip.id}
              onChange={(e) => setSelectedTripId(e.target.value)}
              style={{ minHeight: 36, maxWidth: 190 }}
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => openTripModal('edit')}>
            <Edit3 size={14} />
            <span>Editar</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openTripModal('create')}>
            <Plus size={15} />
            <span>Nova viagem</span>
          </button>
        </div>
      </div>

      {/* Sub-abas: Home / Roteiro / Mala & Reservas */}
      <div className="fin-tabs" role="tablist" aria-label="Visões de Viagem">
        {(
          [
            { id: 'home', label: 'Home' },
            { id: 'roteiro', label: 'Roteiro' },
            { id: 'despesas', label: 'Despesas' },
            { id: 'mala', label: 'Mala & Reservas' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`fin-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ==================== SUB-ABA 1: HOME ==================== */}
      {activeTab === 'home' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Cartão de Embarque + Contagem Regressiva */}
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              <span className="badge badge-accent">{countdownText}</span>
              {activeTrip.transportCompany && (
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {activeTrip.transportCompany}
                </span>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                paddingBottom: 14,
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="fin-eyebrow">Origem</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 600 }}>
                  {activeTrip.origin || 'A definir'}
                </div>
                {activeTrip.origin && (
                  <a
                    href={buildMapsUrl(activeTrip.origin)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', textDecoration: 'underline' }}
                  >
                    Ver no Maps
                  </a>
                )}
              </div>
              <Plane size={18} color="var(--accent-bronze)" />
              <div style={{ textAlign: 'right' }}>
                <div className="fin-eyebrow">Destino</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 600 }}>
                  {activeTrip.destination || activeTrip.title}
                </div>
                {(activeTrip.destination || activeTrip.title) && (
                  <a
                    href={buildMapsUrl(activeTrip.destination || activeTrip.title)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', textDecoration: 'underline' }}
                  >
                    Ver no Maps
                  </a>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: 12,
                marginTop: 14,
              }}
            >
              <div>
                <div className="fin-eyebrow">Ida</div>
                <div className="fin-num" style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                  {activeTrip.departureDate ? formatBrDate(activeTrip.departureDate) : '—'}
                  {activeTrip.departureTime ? ` · ${activeTrip.departureTime}` : ''}
                </div>
              </div>
              <div>
                <div className="fin-eyebrow">Volta</div>
                <div className="fin-num" style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                  {activeTrip.returnDate ? formatBrDate(activeTrip.returnDate) : '—'}
                  {activeTrip.returnTime ? ` · ${activeTrip.returnTime}` : ''}
                </div>
              </div>
              <div>
                <div className="fin-eyebrow">Localizador</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <strong className="fin-num" style={{ fontSize: '0.9rem' }}>
                    {activeTrip.bookingCode || '—'}
                  </strong>
                  {activeTrip.bookingCode && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ minHeight: 26, padding: '0 8px', fontSize: '0.72rem' }}
                      onClick={() => void copyText(activeTrip.bookingCode || '', 'Localizador copiado.')}
                    >
                      <Copy size={12} />
                      <span>Copiar</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Orçamento da Viagem */}
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <span className="fin-eyebrow">Orçamento da viagem</span>
              <span className="fin-num" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {travelers} {travelers === 1 ? 'viajante' : 'viajantes'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8, gap: 12, flexWrap: 'wrap' }}>
              <strong className="fin-num" style={{ fontSize: '1.45rem' }}>
                {formatCurrency(totalSpent)}
              </strong>
              <span className="fin-num" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                de {budget > 0 ? formatCurrency(budget) : 'orçamento não definido'}
              </span>
            </div>

            {budget > 0 && (
              <div className="fin-flow-track" style={{ marginTop: 12 }}>
                <div className="fin-flow-paid" style={{ width: `${budgetPct}%` }} />
              </div>
            )}

            {travelers > 1 && totalSpent > 0 && (
              <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Valor por pessoa ({travelers}x):{' '}
                <strong className="fin-num" style={{ color: 'var(--text-primary)' }}>
                  {formatCurrency(totalSpent / travelers)}
                </strong>
              </div>
            )}

            {budget > 0 && (
              <div style={{ marginTop: 10, fontSize: '0.8rem', color: budgetBalance < 0 ? 'var(--status-danger, #b3402f)' : 'var(--text-secondary)' }}>
                {budgetBalance < 0 ? 'Passou do orçamento em ' : 'Ainda cabe no orçamento '}
                <strong className="fin-num">{formatCurrency(Math.abs(budgetBalance))}</strong>
              </div>
            )}

            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle, var(--border-strong))' }}>
              <span className="fin-eyebrow">Dinheiro que temos</span>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6, gap: 12, flexWrap: 'wrap' }}>
                <strong className="fin-num" style={{ fontSize: '1.25rem' }}>{formatCurrency(savedAmount)}</strong>
                {budget > 0 && (
                  <span className="fin-num" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {cashMissing > 0 ? `faltam ${formatCurrency(cashMissing)} para o orçamento` : 'já cobre o orçamento'}
                  </span>
                )}
              </div>
              {savedAmount > 0 && (
                <div style={{ marginTop: 6, fontSize: '0.8rem', color: cashBalance < 0 ? 'var(--status-danger, #b3402f)' : 'var(--text-secondary)' }}>
                  {cashBalance < 0 ? 'Os gastos passam do que você tem em ' : 'Depois dos gastos ainda sobra '}
                  <strong className="fin-num">{formatCurrency(Math.abs(cashBalance))}</strong>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 36, fontSize: '0.82rem' }}
                  aria-pressed={moveMode === 'add'}
                  onClick={() => setMoveMode(moveMode === 'add' ? null : 'add')}
                >
                  <Plus size={14} /> Adicionar dinheiro
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minHeight: 36, fontSize: '0.82rem' }}
                  aria-pressed={moveMode === 'remove'}
                  onClick={() => setMoveMode(moveMode === 'remove' ? null : 'remove')}
                  disabled={savedAmount <= 0}
                >
                  <Minus size={14} /> Retirar
                </button>
              </div>

              {moveMode && (
                <form
                  onSubmit={(e) => void handleCashMove(e)}
                  style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input fin-num"
                    style={{ flex: '1 1 110px' }}
                    placeholder="Valor (R$)"
                    aria-label={moveMode === 'add' ? 'Valor a adicionar' : 'Valor a retirar'}
                    value={moveAmount}
                    onChange={(e) => setMoveAmount(e.target.value)}
                    autoFocus
                  />
                  <input
                    type="text"
                    className="input"
                    style={{ flex: '2 1 150px' }}
                    placeholder="Observação (opcional)"
                    value={moveNote}
                    onChange={(e) => setMoveNote(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" style={{ minHeight: 38 }}>
                    {moveMode === 'add' ? 'Adicionar' : 'Retirar'}
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* Próximo no Roteiro */}
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span className="fin-eyebrow">Próximo no roteiro</span>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: 28, fontSize: '0.76rem', padding: '0 6px' }}
                onClick={() => setActiveTab('roteiro')}
              >
                Ver roteiro completo
              </button>
            </div>

            {nextPendingActivity ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.96rem' }}>{nextPendingActivity.activity.title}</strong>
                    {nextPendingActivity.activity.category && (
                      <span className="badge">{nextPendingActivity.activity.category}</span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                    {nextPendingActivity.day.title}
                    {nextPendingActivity.activity.timeRange ? ` · ${nextPendingActivity.activity.timeRange}` : ''}
                    {nextPendingActivity.activity.address ? ` · ${nextPendingActivity.activity.address}` : ''}
                  </div>
                </div>

                {nextPendingActivity.activity.address && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      href={buildMapsUrl(nextPendingActivity.activity.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                      style={{ minHeight: 34, fontSize: '0.78rem', padding: '0 12px' }}
                    >
                      <MapPin size={14} />
                      <span>Maps</span>
                    </a>
                    <a
                      href={buildUberUrl(
                        nextPendingActivity.activity.address,
                        nextPendingActivity.activity.title
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary"
                      style={{ minHeight: 34, fontSize: '0.78rem', padding: '0 12px' }}
                    >
                      <Car size={14} />
                      <span>Uber</span>
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Nenhum item pendente no roteiro. Adicione passeios, hotéis ou voos na aba Roteiro.
              </p>
            )}
          </section>
        </div>
      )}

      {/* ==================== SUB-ABA 2: ROTEIRO ==================== */}
      {activeTab === 'roteiro' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Seletor de Dias */}
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
            {activeTrip.days.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`btn ${d.id === currentDay?.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: 34, fontSize: '0.78rem', whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => setSelectedDayId(d.id)}
              >
                {d.title}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-ghost"
              style={{ minHeight: 34, fontSize: '0.78rem', whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={() => void handleAddExtraDay()}
            >
              <Plus size={14} />
              <span>Dia extra</span>
            </button>
          </div>

          <section className="card" style={{ overflow: 'hidden' }}>
            <div className="fin-list-header">
              <div>
                <span className="fin-eyebrow">{currentDay?.title || 'Dia 1'}</span>
                <span style={{ marginLeft: 8, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {sortedActivities.length} {sortedActivities.length === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 32, padding: '0 10px', fontSize: '0.76rem' }}
                onClick={() => openActivityModal()}
              >
                <Plus size={13} />
                <span>Adicionar item</span>
              </button>
            </div>

            {sortedActivities.length === 0 ? (
              <div className="fin-empty-state" style={{ padding: '28px 18px' }}>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  Nenhum item cadastrado neste dia ainda.
                </p>
              </div>
            ) : (
              <div className="fin-items-list">
                {sortedActivities.map((act, idx) => (
                  <div
                    key={act.id}
                    className="fin-item"
                    style={{
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: 10,
                      opacity: act.completed ? 0.62 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{
                            width: 26,
                            height: 26,
                            marginTop: 2,
                            border: '1px solid var(--border-subtle)',
                            backgroundColor: act.completed ? 'var(--accent-bronze)' : 'transparent',
                            color: act.completed ? '#fff' : 'var(--text-muted)',
                          }}
                          aria-label={act.completed ? 'Desmarcar concluído' : 'Marcar como visitado'}
                          onClick={() =>
                            currentDay &&
                            void updateDayActivities(currentDay.id, (acts) =>
                              acts.map((a) => (a.id === act.id ? { ...a, completed: !a.completed } : a))
                            )
                          }
                        >
                          {act.completed && <Check size={13} />}
                        </button>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span
                              className="fin-item-title"
                              style={{ textDecoration: act.completed ? 'line-through' : 'none' }}
                            >
                              {act.title}
                            </span>
                            {act.category && <span className="badge">{act.category}</span>}
                            {act.estimatedCost && (
                              <span className="badge fin-num">{act.estimatedCost}</span>
                            )}
                          </div>
                          <div className="fin-item-meta">
                            {act.timeRange || 'Horário livre'}
                            {act.address ? ` · ${act.address}` : ''}
                          </div>
                          {act.notes && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                              {act.notes}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          disabled={idx === 0}
                          aria-label="Mover para cima"
                          onClick={() =>
                            currentDay &&
                            void updateDayActivities(currentDay.id, (acts) => {
                              const ordered = [...acts].sort((a, b) => a.order - b.order);
                              if (idx <= 0) return ordered;
                              [ordered[idx], ordered[idx - 1]] = [ordered[idx - 1], ordered[idx]];
                              return ordered;
                            })
                          }
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          disabled={idx === sortedActivities.length - 1}
                          aria-label="Mover para baixo"
                          onClick={() =>
                            currentDay &&
                            void updateDayActivities(currentDay.id, (acts) => {
                              const ordered = [...acts].sort((a, b) => a.order - b.order);
                              if (idx >= ordered.length - 1) return ordered;
                              [ordered[idx], ordered[idx + 1]] = [ordered[idx + 1], ordered[idx]];
                              return ordered;
                            })
                          }
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          aria-label="Editar item"
                          onClick={() => openActivityModal(act)}
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 26, height: 26 }}
                          aria-label="Excluir item"
                          onClick={() =>
                            currentDay &&
                            void updateDayActivities(
                              currentDay.id,
                              (acts) => acts.filter((a) => a.id !== act.id),
                              'Item removido.'
                            )
                          }
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {act.address && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingLeft: 36 }}>
                        <a
                          href={buildMapsUrl(act.address)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                        >
                          <MapPin size={13} />
                          <span>Maps</span>
                        </a>
                        <a
                          href={buildUberUrl(act.address, act.title)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                        >
                          <Car size={13} />
                          <span>Uber</span>
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== SUB-ABA: DESPESAS ==================== */}
      {activeTab === 'despesas' && (
        <>
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <div>
                <span className="fin-eyebrow">Orçamento</span>
                <strong className="fin-num" style={{ display: 'block', marginTop: 6, fontSize: '1.05rem' }}>
                  {budget > 0 ? formatCurrency(budget) : '—'}
                </strong>
              </div>
              <div>
                <span className="fin-eyebrow">Temos</span>
                <strong className="fin-num" style={{ display: 'block', marginTop: 6, fontSize: '1.05rem' }}>
                  {formatCurrency(savedAmount)}
                </strong>
              </div>
              <div>
                <span className="fin-eyebrow">Gasto</span>
                <strong className="fin-num" style={{ display: 'block', marginTop: 6, fontSize: '1.05rem' }}>
                  {formatCurrency(totalSpent)}
                </strong>
              </div>
            </div>
            {budget > 0 && (
              <div className="fin-flow-track" style={{ marginTop: 14 }}>
                <div className="fin-flow-paid" style={{ width: `${budgetPct}%` }} />
              </div>
            )}
            {savedAmount > 0 && (
              <div style={{ marginTop: 10, fontSize: '0.8rem', color: cashBalance < 0 ? 'var(--status-danger, #b3402f)' : 'var(--text-secondary)' }}>
                {cashBalance < 0 ? 'Os gastos passam do que você tem em ' : 'Depois dos gastos ainda sobra '}
                <strong className="fin-num">{formatCurrency(Math.abs(cashBalance))}</strong>
              </div>
            )}
            {travelers > 1 && totalSpent > 0 && (
              <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Por pessoa ({travelers}x):{' '}
                <strong className="fin-num" style={{ color: 'var(--text-primary)' }}>
                  {formatCurrency(totalSpent / travelers)}
                </strong>
              </div>
            )}
          </section>

          <section className="card fin-panel" style={{ padding: 20 }}>
            <span className="fin-eyebrow">Registrar gasto</span>
            <form
              onSubmit={(e) => void handleAddExtraExpense(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}
            >
              <input
                type="text"
                className="input"
                style={{ flex: '2 1 160px' }}
                placeholder="Ex.: Uber, almoço, ingresso..."
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
              />
              <input
                type="text"
                inputMode="decimal"
                className="input fin-num"
                style={{ flex: '1 1 100px' }}
                placeholder="Valor (R$)"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" style={{ minHeight: 38 }} aria-label="Adicionar gasto">
                <Plus size={14} />
              </button>
            </form>
          </section>

          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <span className="fin-eyebrow">Gastos por item</span>
              <span className="fin-num" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {expenseItems.length} {expenseItems.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            {expenseItems.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Nenhum gasto ainda. Registre acima ou coloque valores nas atividades do roteiro.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {expenseItems.map((it) => {
                  const pct = totalSpent > 0 ? Math.round((it.amount / totalSpent) * 100) : 0;
                  return (
                    <div
                      key={it.id}
                      style={{ padding: '10px 12px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.9rem', fontWeight: 600, overflowWrap: 'anywhere' }}>{it.title}</div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{it.sub}</div>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 'none' }}>
                          <div style={{ textAlign: 'right' }}>
                            <strong className="fin-num" style={{ fontSize: '0.92rem' }}>{formatCurrency(it.amount)}</strong>
                            {travelers > 1 && (
                              <div className="fin-num" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                {formatCurrency(it.amount / travelers)} por pessoa
                              </div>
                            )}
                          </div>
                          {it.extraId && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 28, height: 28 }}
                              onClick={() => void handleDeleteExtraExpense(it.extraId!)}
                              aria-label={`Remover ${it.title}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="fin-flow-track" style={{ marginTop: 8, height: 4 }}>
                        <div className="fin-flow-paid" style={{ width: `${pct}%` }} />
                      </div>
                      <div style={{ marginTop: 4, fontSize: '0.7rem', color: 'var(--text-muted)' }}>{pct}% do total gasto</div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {(activeTrip.cashMoves || []).length > 0 && (
            <section className="card fin-panel" style={{ padding: 20 }}>
              <span className="fin-eyebrow">Dinheiro adicionado e retirado</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                {(activeTrip.cashMoves || []).slice(0, 15).map((m) => (
                  <div
                    key={m.id}
                    style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 10px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--bg-elevated)', fontSize: '0.84rem' }}
                  >
                    <span>
                      {m.type === 'add' ? 'Adicionou' : 'Retirou'}
                      <span style={{ color: 'var(--text-muted)' }}>
                        {' · '}
                        {formatBrDate(m.date)}
                        {m.note ? ' · ' + m.note : ''}
                      </span>
                    </span>
                    <strong className="fin-num">
                      {m.type === 'add' ? '+' : '−'} {formatCurrency(m.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* ==================== SUB-ABA 3: MALA & RESERVAS ==================== */}
      {activeTab === 'mala' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Checklist de Mala */}
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Briefcase size={16} color="var(--accent-bronze)" />
                <span className="fin-eyebrow">Checklist de mala</span>
                <span className="fin-num" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {packingCheckedCount}/{packingList.length} ({packingPct}%)
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                onClick={() => void handleGenerateBasicPacking()}
              >
                Gerar lista básica
              </button>
            </div>

            {packingList.length > 0 && (
              <div className="fin-flow-track" style={{ marginBottom: 14 }}>
                <div className="fin-flow-paid" style={{ width: `${packingPct}%` }} />
              </div>
            )}

            <form
              onSubmit={(e) => void handleAddPackingItem(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}
            >
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 180px' }}
                placeholder="Adicionar item na mala..."
                value={newPackLabel}
                onChange={(e) => setNewPackLabel(e.target.value)}
              />
              <select
                className="input"
                style={{ width: 135 }}
                value={newPackCategory}
                onChange={(e) => setNewPackCategory(e.target.value as TripPackingCategory)}
              >
                {PACKING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary" style={{ minHeight: 38 }}>
                <Plus size={14} />
              </button>
            </form>

            {packingList.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Sua mala está vazia. Adicione itens acima ou toque em &ldquo;Gerar lista básica&rdquo;.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {PACKING_CATEGORIES.map((cat) => {
                  const items = packingList.filter((i) => i.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat}>
                      <div className="fin-eyebrow" style={{ marginBottom: 6 }}>
                        {cat}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {items.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '6px 8px',
                              borderRadius: 'var(--radius-sm)',
                              backgroundColor: 'var(--bg-elevated)',
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={() => void handleTogglePacking(item.id)}
                              />
                              <span
                                style={{
                                  fontSize: '0.86rem',
                                  textDecoration: item.checked ? 'line-through' : 'none',
                                  opacity: item.checked ? 0.6 : 1,
                                }}
                              >
                                {item.label}
                              </span>
                            </label>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 24, height: 24 }}
                              aria-label={`Remover ${item.label}`}
                              onClick={() => void handleDeletePacking(item.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Cofre de Reservas Offline */}
          <section className="card" style={{ overflow: 'hidden' }}>
            <div className="fin-list-header">
              <span className="fin-eyebrow">Cofre de reservas offline ({reservations.length})</span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                onClick={() => setResModalOpen(true)}
              >
                <Plus size={13} />
                <span>Nova reserva</span>
              </button>
            </div>

            {reservations.length === 0 ? (
              <div className="fin-empty-state" style={{ padding: '24px 18px' }}>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Salve hospedagens, voos e vouchers aqui para acessar mesmo sem internet.
                </p>
              </div>
            ) : (
              <div className="fin-items-list">
                {reservations.map((res) => (
                  <div
                    key={res.id}
                    className="fin-item"
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="fin-item-title">{res.title}</span>
                          {res.code && (
                            <button
                              type="button"
                              className="badge"
                              style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => void copyText(res.code, 'Código da reserva copiado.')}
                            >
                              <span>{res.code}</span>
                              <Copy size={11} />
                            </button>
                          )}
                        </div>
                        <div className="fin-item-meta">
                          {res.dateTime}
                          {res.address ? `${res.dateTime ? ' · ' : ''}${res.address}` : ''}
                        </div>
                        {res.notes && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                            {res.notes}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Remover ${res.title}`}
                        onClick={() => void handleDeleteReservation(res.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>

                    {res.address && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <a
                          href={buildMapsUrl(res.address)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: '0.72rem' }}
                        >
                          <MapPin size={12} />
                          <span>Maps</span>
                        </a>
                        <a
                          href={buildUberUrl(res.address, res.title)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: '0.72rem' }}
                        >
                          <Car size={12} />
                          <span>Uber</span>
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Gastos Extras da Viagem */}
          <section className="card fin-panel" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <span className="fin-eyebrow">Gastos extras da viagem</span>
              <strong className="fin-num" style={{ fontSize: '0.9rem' }}>
                {formatCurrency(extraSpent)}
              </strong>
            </div>

            <form
              onSubmit={(e) => void handleAddExtraExpense(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}
            >
              <input
                type="text"
                className="input"
                style={{ flex: '2 1 160px' }}
                placeholder="Ex.: Uber aeroporto, Almoço..."
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
              />
              <input
                type="text"
                inputMode="decimal"
                className="input fin-num"
                style={{ flex: '1 1 100px' }}
                placeholder="Valor (R$)"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" style={{ minHeight: 38 }}>
                <Plus size={14} />
              </button>
            </form>

            {extraExpenses.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {extraExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-elevated)',
                      fontSize: '0.84rem',
                    }}
                  >
                    <span>{ex.title}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <strong className="fin-num">{formatCurrency(ex.amount)}</strong>
                      {travelers > 1 && (
                        <span className="fin-num" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          ({formatCurrency(ex.amount / travelers)}/p)
                        </span>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 24, height: 24 }}
                        onClick={() => void handleDeleteExtraExpense(ex.id)}
                        aria-label={`Remover ${ex.title}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== MODAL: VIAGEM ==================== */}
      <Dialog
        open={tripModalOpen}
        title={editingTripMode === 'create' ? 'Nova viagem' : 'Editar viagem'}
        onClose={() => setTripModalOpen(false)}
      >
        <form className="form-grid" onSubmit={(e) => void handleSaveTripForm(e)}>
          <label className="field">
            <span className="field-label">Título da viagem *</span>
            <input
              type="text"
              className="input"
              value={tripForm.title}
              onChange={(e) => setTripForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex.: Férias no Nordeste"
              required
            />
          </label>

          <div className="form-row-2">
            <div className="field">
              <span className="field-label">Cidade de origem</span>
              <input
                type="text"
                className="input"
                value={tripForm.origin}
                onChange={(e) => handleCitySearch('origin', e.target.value)}
                placeholder="Ex.: São Paulo"
              />
              {originSuggestions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                  {originSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        fontSize: '0.72rem',
                        padding: '5px 8px',
                        minHeight: 28,
                        height: 'auto',
                      }}
                      onClick={() => {
                        setTripForm((p) => ({ ...p, origin: sug }));
                        setOriginSuggestions([]);
                      }}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="field">
              <span className="field-label">Cidade de destino</span>
              <input
                type="text"
                className="input"
                value={tripForm.destination}
                onChange={(e) => handleCitySearch('destination', e.target.value)}
                placeholder="Ex.: Maceió"
              />
              {destSuggestions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                  {destSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        fontSize: '0.72rem',
                        padding: '5px 8px',
                        minHeight: 28,
                        height: 'auto',
                      }}
                      onClick={() => {
                        setTripForm((p) => ({ ...p, destination: sug }));
                        setDestSuggestions([]);
                      }}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Data de ida</span>
              <input
                type="date"
                className="input"
                value={tripForm.departureDate}
                onChange={(e) => setTripForm((p) => ({ ...p, departureDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span className="field-label">Hora de ida</span>
              <input
                type="time"
                className="input"
                value={tripForm.departureTime}
                onChange={(e) => setTripForm((p) => ({ ...p, departureTime: e.target.value }))}
              />
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Data de volta</span>
              <input
                type="date"
                className="input"
                value={tripForm.returnDate}
                onChange={(e) => setTripForm((p) => ({ ...p, returnDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span className="field-label">Hora de volta</span>
              <input
                type="time"
                className="input"
                value={tripForm.returnTime}
                onChange={(e) => setTripForm((p) => ({ ...p, returnTime: e.target.value }))}
              />
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Transporte / Companhia</span>
              <input
                type="text"
                className="input"
                value={tripForm.transportCompany}
                onChange={(e) => setTripForm((p) => ({ ...p, transportCompany: e.target.value }))}
                placeholder="Ex.: Azul, Carro, Ônibus"
              />
            </label>
            <label className="field">
              <span className="field-label">Código localizador</span>
              <input
                type="text"
                className="input"
                value={tripForm.bookingCode}
                onChange={(e) => setTripForm((p) => ({ ...p, bookingCode: e.target.value }))}
                placeholder="Ex.: ABC123"
              />
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Orçamento previsto (R$)</span>
              <input
                type="text"
                inputMode="decimal"
                className="input fin-num"
                value={tripForm.budget}
                onChange={(e) => setTripForm((p) => ({ ...p, budget: e.target.value }))}
                placeholder="2.500,00"
              />
            </label>
            <label className="field">
              <span className="field-label">Viajantes</span>
              <input
                type="number"
                min={1}
                max={30}
                className="input fin-num"
                value={tripForm.travelers}
                onChange={(e) => setTripForm((p) => ({ ...p, travelers: e.target.value }))}
              />
            </label>
          </div>

          <div className="form-actions" style={{ justifyContent: 'space-between' }}>
            {editingTripMode === 'edit' && isPersisted ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setTripModalOpen(false);
                  void handleDeleteCurrentTrip();
                }}
              >
                Excluir
              </button>
            ) : (
              <span />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setTripModalOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Salvar
              </button>
            </div>
          </div>
        </form>
      </Dialog>

      {/* ==================== MODAL: ITEM DO ROTEIRO ==================== */}
      <Dialog
        open={actModalOpen}
        title={editingActId ? 'Editar item do roteiro' : 'Novo item do roteiro'}
        onClose={() => setActModalOpen(false)}
      >
        <form className="form-grid" onSubmit={(e) => void handleSaveActivity(e)}>
          <label className="field">
            <span className="field-label">Nome do local / atividade *</span>
            <input
              type="text"
              className="input"
              value={actForm.title}
              onChange={(e) => setActForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex.: Check-in no hotel, Passeio de barco..."
              required
            />
          </label>

          <div className="field">
            <span className="field-label">Endereço (busca rápida OpenStreetMap ou texto livre)</span>
            <input
              type="text"
              className="input"
              value={actForm.address}
              onChange={(e) => handleAddressChange(e.target.value)}
              placeholder="Digite rua, bairro ou ponto turístico..."
            />
            {searchingAddress && (
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Buscando sugestões...
              </span>
            )}
            {addressSuggestions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                {addressSuggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      fontSize: '0.74rem',
                      padding: '6px 10px',
                      minHeight: 32,
                      height: 'auto',
                    }}
                    onClick={() => {
                      setActForm((p) => ({ ...p, address: sug }));
                      setAddressSuggestions([]);
                    }}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Horário</span>
              <input
                type="text"
                className="input"
                value={actForm.timeRange}
                onChange={(e) => setActForm((p) => ({ ...p, timeRange: e.target.value }))}
                placeholder="Ex.: 09:00 ou Manhã"
              />
            </label>
            <label className="field">
              <span className="field-label">Categoria</span>
              <select
                className="input"
                value={actForm.category}
                onChange={(e) =>
                  setActForm((p) => ({ ...p, category: e.target.value as TripActivityCategory }))
                }
              >
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field-label">Valor estimado (R$)</span>
            <input
              type="text"
              inputMode="decimal"
              className="input fin-num"
              value={actForm.cost}
              onChange={(e) => setActForm((p) => ({ ...p, cost: e.target.value }))}
              placeholder="0,00"
            />
          </label>

          <label className="field">
            <span className="field-label">Observação</span>
            <input
              type="text"
              className="input"
              value={actForm.notes}
              onChange={(e) => setActForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Ex.: Levar documento, ingresso já pago..."
            />
          </label>

          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar item
            </button>
          </div>
        </form>
      </Dialog>

      {/* ==================== MODAL: NOVA RESERVA OFFLINE ==================== */}
      <Dialog open={resModalOpen} title="Nova reserva offline" onClose={() => setResModalOpen(false)}>
        <form className="form-grid" onSubmit={(e) => void handleSaveReservation(e)}>
          <label className="field">
            <span className="field-label">Título (Hotel, Voo, Voucher) *</span>
            <input
              type="text"
              className="input"
              value={resForm.title}
              onChange={(e) => setResForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex.: Hotel Beira-Mar, Voo GOL 1234"
              required
            />
          </label>
          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Código / Localizador</span>
              <input
                type="text"
                className="input"
                value={resForm.code}
                onChange={(e) => setResForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="Ex.: XYZ987"
              />
            </label>
            <label className="field">
              <span className="field-label">Check-in / Horário</span>
              <input
                type="text"
                className="input"
                value={resForm.dateTime}
                onChange={(e) => setResForm((p) => ({ ...p, dateTime: e.target.value }))}
                placeholder="Ex.: 14h00"
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Endereço</span>
            <input
              type="text"
              className="input"
              value={resForm.address}
              onChange={(e) => setResForm((p) => ({ ...p, address: e.target.value }))}
              placeholder="Endereço para abrir no Maps / Uber"
            />
          </label>
          <label className="field">
            <span className="field-label">Notas</span>
            <input
              type="text"
              className="input"
              value={resForm.notes}
              onChange={(e) => setResForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Café da manhã incluso, senha do Wi-Fi..."
            />
          </label>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setResModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Salvar reserva
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
