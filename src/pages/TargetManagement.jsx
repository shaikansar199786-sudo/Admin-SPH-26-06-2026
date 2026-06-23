import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { auth, db } from '../firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, addDoc, serverTimestamp, doc, getDoc, updateDoc, getDocs, onSnapshot } from 'firebase/firestore';
import { Target, Calendar, TrendingUp, DollarSign, Edit, Save, RefreshCw, ArrowLeft, LogOut, Building2, Users, UserCheck, IndianRupee, Briefcase, FileImage, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import logo from '../assets/SPH ADMIN.png';

const TargetManagement = () => {
  const { userData } = useAuth();
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === 'true');
  const toggleSidebar = () => {
    const nextVal = !isCollapsed;
    setIsCollapsed(nextVal);
    localStorage.setItem('sidebar-collapsed', String(nextVal));
  };
  const [branches, setBranches] = useState([]);
  const [targets, setTargets] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [editingTarget, setEditingTarget] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [salesData, setSalesData] = useState({});
  const [consultationData, setConsultationData] = useState({});
  const [consultationRevenueData, setConsultationRevenueData] = useState({});
  const [pharmacyData, setPharmacyData] = useState({});
  const [historyData, setHistoryData] = useState([]);

  useEffect(() => {
    const today = new Date();
    const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    setSelectedMonth(monthKey);
    
    fetchBranches();
    const unsubscribeTargets = fetchTargets(monthKey);
    fetchSalesData(monthKey);
    fetchConsultationData(monthKey);
    fetchConsultationRevenueData(monthKey);
    fetchPharmacyData(monthKey);
    fetchHistoryData();

    return () => {
      if (unsubscribeTargets) unsubscribeTargets();
    };
  }, []);

  // Auto-sync true revenue to Firebase so Receptionist Dashboard sees the correct amount
  useEffect(() => {
    if (Object.keys(targets).length === 0 || branches.length === 0) return;
    
    branches.forEach(branch => {
      const targetData = targets[branch.id];
      if (targetData && targetData.id) {
        const consultationRevenue = consultationRevenueData[branch.id] || consultationRevenueData[branch.name] || 0;
        const pharmacy = pharmacyData[branch.id] || pharmacyData[branch.name] || 0;
        const totalRevenue = consultationRevenue + pharmacy;
        
        if (targetData.reached !== totalRevenue) {
          updateDoc(doc(db, 'monthly_targets', targetData.id), { reached: totalRevenue }).catch(console.error);
        }
      }
    });
  }, [targets, consultationRevenueData, pharmacyData, branches]);

  const fetchBranches = async () => {
    setLoading(true);
    try {
      // Try fetching from users collection with role='branch' first
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('role', '==', 'branch'));
      const snapshot = await getDocs(q);
      
      const branchesList = [];
      snapshot.forEach(doc => {
        branchesList.push({ id: doc.id, ...doc.data() });
      });
      
      console.log('Fetched branches from users:', branchesList.length);
      
      if (branchesList.length > 0) {
        setBranches(branchesList);
        setLoading(false);
        return;
      }
      
      // Fallback to branches collection
      const branchesRef = collection(db, 'branches');
      const q2 = query(branchesRef);
      const snapshot2 = await getDocs(q2);
      
      const branchesList2 = [];
      snapshot2.forEach(doc => {
        branchesList2.push({ id: doc.id, ...doc.data() });
      });
      
      console.log('Fetched branches from branches collection:', branchesList2.length);
      
      setBranches(branchesList2);
      console.log('Branch IDs:', branchesList2.map(b => ({ id: b.id, name: b.name })));
      setLoading(false);
    } catch (error) {
      console.error('Error fetching branches:', error);
      setLoading(false);
    }
  };

  const fetchTargets = (monthKey) => {
    try {
      const targetsRef = collection(db, 'monthly_targets');
      const q = query(targetsRef, where('month', '==', monthKey));
      
      console.log('Fetching targets for month:', monthKey);
      
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const targetsMap = {};
        snapshot.forEach(doc => {
          const data = doc.data();
          targetsMap[data.branchId] = { id: doc.id, ...data };
        });
        console.log('Fetched targets:', Object.keys(targetsMap).length, 'targets');
        console.log('Targets data:', targetsMap);
        setTargets(targetsMap);
      }, (error) => {
        console.error('Error fetching targets:', error);
      });

      return unsubscribe;
    } catch (error) {
      console.error('Error setting up targets listener:', error);
    }
  };

  const fetchSalesData = async (monthKey) => {
    try {
      const salesRef = collection(db, 'transactions');
      const snapshot = await getDocs(salesRef);
      
      const salesMap = {};
      const [year, month] = monthKey.split('-');
      
      console.log('Total transactions found:', snapshot.size);
      
      snapshot.forEach(doc => {
        const data = doc.data();
        // Check if transaction is in the selected month
        if (data.timestamp) {
          const transactionDate = new Date(data.timestamp.seconds * 1000);
          const transactionMonth = `${transactionDate.getFullYear()}-${String(transactionDate.getMonth() + 1).padStart(2, '0')}`;
          
          if (transactionMonth === monthKey) {
            // Try multiple possible branch ID fields
            const branchId = data.branchId || data.branchName || data.branch;
            if (!salesMap[branchId]) {
              salesMap[branchId] = 0;
            }
            salesMap[branchId] += data.amount || 0;
            console.log('Transaction:', { branchId, amount: data.amount, type: data.type });
          }
        }
      });
      console.log('Fetched sales data:', salesMap);
      setSalesData(salesMap);
    } catch (error) {
      console.error('Error fetching sales data:', error);
    }
  };

  const fetchConsultationData = async (monthKey) => {
    try {
      const patientsRef = collection(db, 'patients');
      const snapshot = await getDocs(patientsRef);
      
      const consultationMap = {};
      const [year, month] = monthKey.split('-');
      
      snapshot.forEach(doc => {
        const data = doc.data();
        // Check if patient appointment is in the selected month
        if (data.appointmentDate) {
          const appointmentDate = new Date(data.appointmentDate);
          const appointmentMonth = `${appointmentDate.getFullYear()}-${String(appointmentDate.getMonth() + 1).padStart(2, '0')}`;
          
          if (appointmentMonth === monthKey) {
            const branchId = data.branchId || data.branchName;
            if (!consultationMap[branchId]) {
              consultationMap[branchId] = 0;
            }
            consultationMap[branchId]++;
          }
        }
      });
      console.log('Fetched consultation data:', consultationMap);
      setConsultationData(consultationMap);
    } catch (error) {
      console.error('Error fetching consultation data:', error);
    }
  };

  const fetchConsultationRevenueData = async (monthKey) => {
    try {
      const consultationRevenueMap = {};

      const parseDateMonth = (rawDateStr) => {
        if (!rawDateStr) return null;
        let d = null;
        if (rawDateStr.toDate) d = rawDateStr.toDate();
        else if (rawDateStr.seconds) d = new Date(rawDateStr.seconds * 1000);
        else if (typeof rawDateStr === 'string') {
          if (rawDateStr.includes('/')) {
            const parts = rawDateStr.split('/');
            if (parts.length === 3) d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
          } else if (rawDateStr.includes('-') && rawDateStr.split('-')[0].length === 4) {
            d = new Date(rawDateStr);
          } else {
            d = new Date(rawDateStr);
          }
        } else {
          d = new Date(rawDateStr);
        }
        if (d && !isNaN(d.getTime())) {
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        }
        return null;
      };

      const parseAnyDateObj = (raw) => {
        if (!raw) return null;
        if (raw.toDate) return raw.toDate();
        if (raw.seconds) return new Date(raw.seconds * 1000);
        if (typeof raw === 'string') {
            if (raw.includes('/')) {
                const parts = raw.split('/');
                if (parts.length === 3) return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
            } else if (raw.includes('-') && raw.split('-')[0].length === 4) {
                return new Date(raw);
            }
        }
        const d = new Date(raw);
        if (!isNaN(d.getTime())) return d;
        return null;
      };

      // 1. Fetch Patients
      const patientsSnap = await getDocs(collection(db, 'patients'));
      const pList = [];
      patientsSnap.forEach(d => pList.push({ id: d.id, ...d.data() }));

      // 2. Fetch Transactions (Consultation)
      const tSnap = await getDocs(query(collection(db, 'transactions'), where('type', '==', 'consultation')));
      
      const list = [...pList];
      const existingKeys = new Set(list.map(p => {
          const d = parseAnyDateObj(p.paymentCollectedAt || p.appointmentDate || p.createdAt || p.date);
          return `${p.id}_${d ? d.toDateString() : ''}`;
      }));

      tSnap.forEach(tDoc => {
          const t = tDoc.data();
          const tDate = parseAnyDateObj(t.timestamp);
          const k = `${t.patientId}_${tDate ? tDate.toDateString() : ''}`;

          if (!existingKeys.has(k)) {
              list.push({
                  id: tDoc.id,
                  branchName: t.branch || t.branchName || 'Unknown',
                  branchId: t.branchId || '',
                  paymentCollectedAt: t.timestamp,
                  paymentStatus: 'paid',
                  paymentAmount: t.amount,
                  itemsPaid: { consultation: t.amount }
              });
              existingKeys.add(k);
          }
      });

      list.forEach(patient => {
        const isConsultationPayment = patient.paymentStatus === 'paid'
            ? (!patient.itemsPaid || patient.itemsPaid.consultation > 0 || (patient.itemsPaid.consultation === undefined && patient.itemsPaid.medicine === undefined))
            : true;
            
        if (isConsultationPayment && patient.paymentStatus === 'paid') {
          const rawDate = patient.paymentCollectedAt || patient.appointmentDate || patient.createdAt || patient.date;
          if (parseDateMonth(rawDate) === monthKey) {
            let branchId = patient.branchId;
            if (!branchId || branchId === 'Unknown') branchId = patient.branchName;
            if (!branchId || branchId === 'Unknown') branchId = 'Unknown';
            const amount = Number(patient.itemsPaid?.consultation !== undefined ? patient.itemsPaid.consultation : (patient.paymentAmount || 0));
            if (!consultationRevenueMap[branchId]) consultationRevenueMap[branchId] = 0;
            consultationRevenueMap[branchId] += amount;
          }
        }
      });

      console.log('Fetched True consultation revenue data:', consultationRevenueMap);
      setConsultationRevenueData(consultationRevenueMap);
    } catch (error) {
      console.error('Error fetching consultation revenue data:', error);
    }
  };

  const fetchPharmacyData = async (monthKey) => {
    try {
      const pharmacyMap = {};

      const parseDateMonth = (rawDateStr) => {
        if (!rawDateStr) return null;
        let d = null;
        if (rawDateStr.toDate) d = rawDateStr.toDate();
        else if (rawDateStr.seconds) d = new Date(rawDateStr.seconds * 1000);
        else if (typeof rawDateStr === 'string') {
          if (rawDateStr.includes('/')) {
            const parts = rawDateStr.split('/');
            if (parts.length === 3) d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
          } else if (rawDateStr.includes('-') && rawDateStr.split('-')[0].length === 4) {
            d = new Date(rawDateStr);
          } else {
            d = new Date(rawDateStr);
          }
        } else {
          d = new Date(rawDateStr);
        }
        if (d && !isNaN(d.getTime())) {
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        }
        return null;
      };

      // 1. Pharmacy Transactions
      const transSnap = await getDocs(collection(db, 'transactions'));
      transSnap.forEach(doc => {
        const data = doc.data();
        if (data.type !== 'consultation') {
          if (parseDateMonth(data.timestamp) === monthKey) {
            let branchId = data.branchId;
            if (!branchId || branchId === 'Unknown') branchId = data.branchName || data.branch;
            if (!branchId || branchId === 'Unknown') branchId = 'Unknown';
            if (!pharmacyMap[branchId]) pharmacyMap[branchId] = 0;
            pharmacyMap[branchId] += Number(data.amount || 0);
          }
        }
      });

      // 2. Medicine Forms
      const formsSnap = await getDocs(collection(db, 'medicine_requests'));
      formsSnap.forEach(doc => {
        const data = doc.data();
        if (data.paymentStatus === 'paid') {
          if (parseDateMonth(data.paymentCollectedAt || data.updatedAt || data.requestedAt) === monthKey) {
            let branchId = data.branchId;
            if (!branchId || branchId === 'Unknown') branchId = data.branchName;
            if (!branchId || branchId === 'Unknown') branchId = 'Unknown';
            if (!pharmacyMap[branchId]) pharmacyMap[branchId] = 0;
            pharmacyMap[branchId] += Number(data.paymentAmount || data.amountPaid || 0);
          }
        }
      });

      console.log('Fetched True pharmacy revenue data:', pharmacyMap);
      setPharmacyData(pharmacyMap);
    } catch (error) {
      console.error('Error fetching pharmacy data:', error);
    }
  };

  const fetchHistoryData = async () => {
    try {
      const today = new Date();
      const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const monthKey = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;
      
      const targetsRef = collection(db, 'monthly_targets');
      const q = query(targetsRef, where('month', '==', monthKey));
      const snapshot = await getDocs(q);
      
      const historyList = [];
      snapshot.forEach(doc => {
        historyList.push({ id: doc.id, ...doc.data() });
      });
      setHistoryData(historyList);
    } catch (error) {
      console.error('Error fetching history data:', error);
    }
  };

  const handleMonthChange = (e) => {
    const newMonth = e.target.value;
    setSelectedMonth(newMonth);
    fetchTargets(newMonth);
    fetchSalesData(newMonth);
    fetchConsultationData(newMonth);
    fetchConsultationRevenueData(newMonth);
    fetchPharmacyData(newMonth);
  };

  const handleEditTarget = (branchId, currentTarget) => {
    setEditingTarget(branchId);
    setEditValue(currentTarget.toString());
  };

  const handleSaveTarget = async (branchId) => {
    if (!editingTarget || !editValue) return;
    
    setSaving(true);
    try {
      const numericTarget = parseInt(editValue.toString().replace(/\D/g, ''), 10) || 0;
      const targetData = targets[branchId];
      if (targetData && targetData.id) {
        await updateDoc(doc(db, 'monthly_targets', targetData.id), {
          target: numericTarget,
          editedBy: userData?.name || 'Admin',
          editedById: userData?.uid || '',
          editedAt: serverTimestamp()
        });
      } else {
        // Create new target if it doesn't exist
        const branch = branches.find(b => b.id === branchId);
        await addDoc(collection(db, 'monthly_targets'), {
          branchId: branchId,
          branchName: branch?.name || '',
          month: selectedMonth,
          target: numericTarget,
          reached: 0,
          setBy: userData?.name || 'Admin',
          setById: userData?.uid || '',
          setAt: serverTimestamp(),
          canEdit: true // Admin can edit
        });
      }
      setEditingTarget(null);
      setEditValue('');
    } catch (error) {
      console.error('Error saving target:', error);
      alert('Failed to save target');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingTarget(null);
    setEditValue('');
  };

  const handleAddTarget = async (branchId) => {
    const branch = branches.find(b => b.id === branchId);
    if (!branch) return;
    
    setEditingTarget(branchId);
    setEditValue('');
  };

  const getMonthName = (monthKey) => {
    const [year, month] = monthKey.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1, 1);
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  const calculatePercentage = (reached, target) => {
    if (!target || target === 0) return 0;
    return Math.round((reached / target) * 100);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  return (
    <div className="app-container">
      <aside className={`sidebar ${isCollapsed ? 'collapsed' : ''}`}>
        <div style={{ 
          display: 'flex', 
          flexDirection: isCollapsed ? 'column' : 'row', 
          alignItems: 'center', 
          justifyContent: isCollapsed ? 'center' : 'space-between',
          gap: '8px', 
          padding: isCollapsed ? '16px 8px 12px 8px' : '16px 16px 12px 16px', 
          margin: isCollapsed ? '-16px -8px 0 -8px' : '-16px -16px 0 -16px',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid rgba(0, 0, 0, 0.1)',
          width: 'calc(100% + ' + (isCollapsed ? '16px' : '32px') + ')',
          transition: 'all 0.3s ease'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
            <img src={logo} alt="Logo" style={{ height: isCollapsed ? '35px' : '45px', transition: 'all 0.3s ease' }} />
            {!isCollapsed && (
              <span style={{ 
                color: 'var(--primary-color)', 
                fontWeight: '700', 
                fontSize: '0.85rem', 
                lineHeight: '1.2',
                whiteSpace: 'normal',
                wordBreak: 'break-word',
                display: 'block'
              }}>
                Spiritual Homeo Clinic
              </span>
            )}
          </div>
          <button 
            onClick={toggleSidebar} 
            className="sidebar-toggle-btn"
            style={{ 
              border: 'none', 
              background: 'transparent', 
              cursor: 'pointer', 
              padding: '6px', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center' 
            }}
          >
            {isCollapsed ? <ChevronRight size={20} color="var(--primary-color)" /> : <ChevronLeft size={20} color="var(--primary-color)" />}
          </button>
        </div>
        <p className="sidebar-text" style={{ color: 'var(--primary-color)', fontSize: '0.75rem', fontWeight: 700, textAlign: 'center', marginTop: '-12px' }}>
          Super Admin Portal
        </p>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, marginTop: '20px' }}>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Building2 size={18} />
              <span className="sidebar-text">Manage Branches</span>
            </button>
          </Link>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Users size={18} />
              <span className="sidebar-text">Global Patient List</span>
            </button>
          </Link>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <UserCheck size={18} />
              <span className="sidebar-text">Staff Management</span>
            </button>
          </Link>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <IndianRupee size={18} />
              <span className="sidebar-text">Consultation Revenue</span>
            </button>
          </Link>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Briefcase size={18} />
              <span className="sidebar-text">Pharmacy Revenue</span>
            </button>
          </Link>
          <Link to="/" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <FileImage size={18} />
              <span className="sidebar-text">Manage Banners</span>
            </button>
          </Link>
          <Link to="/attendance" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Clock size={18} />
              <span className="sidebar-text">Global Attendance</span>
            </button>
          </Link>
          <Link to="/working-hours" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Clock size={18} />
              <span className="sidebar-text">Staff Working Hours</span>
            </button>
          </Link>
          <Link to="/targets" style={{ textDecoration: 'none' }}>
            <button
              style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: 'none', background: 'transparent', color: '#ffffff', fontWeight: 700, cursor: 'pointer', transition: 'all 0.2s', fontSize: '0.8rem', whiteSpace: 'nowrap', width: '100%' }}
            >
              <Target size={18} />
              <span className="sidebar-text">Target Management</span>
            </button>
          </Link>
        </nav>

        <button 
          style={{ textAlign: 'left', display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.3)', background: 'transparent', color: 'white', fontWeight: 500, cursor: 'pointer', transition: 'all 0.2s', marginTop: 'auto', fontSize: '0.85rem', whiteSpace: 'nowrap' }} 
          onClick={handleLogout}
        >
          <LogOut size={18} />
          <span className="sidebar-text">Sign Out</span>
        </button>
      </aside>

      <main className="main-content">
        <div className="target-management">
          <div className="page-header">
            <h1><Target className="icon" /> Target Management</h1>
            <p className="subtitle">View and manage monthly targets for all branches</p>
          </div>

          <div className="controls-section">
            <div className="month-selector">
              <label>Select Month:</label>
              <input
                type="month"
                value={selectedMonth}
                onChange={handleMonthChange}
                className="month-input"
              />
              <button onClick={() => {
                const today = new Date();
                const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
                setSelectedMonth(monthKey);
                fetchTargets(monthKey);
                fetchSalesData(monthKey);
                fetchConsultationData(monthKey);
                fetchConsultationRevenueData(monthKey);
                fetchPharmacyData(monthKey);
              }} className="refresh-btn">
                <RefreshCw size={16} /> Current Month
              </button>
            </div>
          </div>

          <div className="summary-stats">
            <div className="summary-card">
              <span className="summary-label">Total Branches</span>
              <span className="summary-value">{branches.length}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Total Consultations</span>
              <span className="summary-value">{Object.values(consultationData).reduce((a, b) => a + b, 0)}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Consultation Revenue</span>
              <span className="summary-value">₹{Object.values(consultationRevenueData).reduce((a, b) => a + b, 0).toLocaleString()}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Pharmacy Revenue</span>
              <span className="summary-value">₹{Object.values(pharmacyData).reduce((a, b) => a + b, 0).toLocaleString()}</span>
            </div>
            <div className="summary-card">
              <span className="summary-label">Total Revenue</span>
              <span className="summary-value">₹{(Object.values(consultationRevenueData).reduce((a, b) => a + b, 0) + Object.values(pharmacyData).reduce((a, b) => a + b, 0)).toLocaleString()}</span>
            </div>
          </div>

          <div className="month-display">
            <h2><Calendar className="icon" /> {getMonthName(selectedMonth)}</h2>
          </div>

          {loading ? (
            <div className="loading">Loading...</div>
          ) : branches.length === 0 ? (
            <div className="empty-state">
              <Target size={48} color="#64748b" />
              <h3>No branches found</h3>
              <p>Please add branches in the system to manage targets.</p>
            </div>
          ) : (
            <div className="targets-grid">
              {branches.map(branch => {
                const targetData = targets[branch.id];
                // Try matching by ID first, then by name
                const sales = salesData[branch.id] || salesData[branch.name] || 0;
                const consultations = consultationData[branch.id] || consultationData[branch.name] || 0;
                const consultationRevenue = consultationRevenueData[branch.id] || consultationRevenueData[branch.name] || 0;
                const pharmacy = pharmacyData[branch.id] || pharmacyData[branch.name] || 0;
                const target = targetData?.target || 0;
                const totalRevenue = consultationRevenue + pharmacy;
                const reached = totalRevenue;
                const percentage = calculatePercentage(reached, target);
                
                return (
                  <div key={branch.id} className="target-card">
                    <div className="card-header">
                      <h3>{branch.name}</h3>
                      {targetData && (
                        <span className={`status-badge ${targetData.setBy === 'Auto-generated' ? 'auto' : 'manual'}`}>
                          {targetData.setBy}
                        </span>
                      )}
                    </div>
                    
                    <div className="target-stats">
                      <div className="stat-item">
                        <span className="label">Target:</span>
                        {editingTarget === branch.id ? (
                          <div className="edit-input-group">
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="edit-input"
                              placeholder="Enter target"
                            />
                            <button
                              onClick={() => handleSaveTarget(branch.id)}
                              disabled={saving}
                              className="save-btn"
                            >
                              <Save size={16} />
                            </button>
                            <button
                              onClick={handleCancelEdit}
                              className="cancel-btn"
                            >
                              <ArrowLeft size={16} />
                            </button>
                          </div>
                        ) : (
                          <span className="value">{target || 'Not Set'}</span>
                        )}
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Consultations:</span>
                        <span className="value">{consultations}</span>
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Consultation Revenue:</span>
                        <span className="value">₹{consultationRevenue.toLocaleString()}</span>
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Pharmacy Revenue:</span>
                        <span className="value">₹{pharmacy.toLocaleString()}</span>
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Total Revenue:</span>
                        <span className="value">₹{totalRevenue.toLocaleString()}</span>
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Reached:</span>
                        <span className="value">{reached}</span>
                      </div>
                      
                      <div className="stat-item">
                        <span className="label">Progress:</span>
                        <div className="progress-bar">
                          <div 
                            className="progress-fill" 
                            style={{ width: `${Math.min(percentage, 100)}%` }}
                          />
                          <span className="percentage">{percentage}%</span>
                        </div>
                      </div>
                    </div>
                    
                    <div className="card-actions">
                      {targetData ? (
                        <button
                          onClick={() => handleEditTarget(branch.id, target)}
                          disabled={saving}
                          className="edit-btn"
                        >
                          <Edit size={16} /> Edit Target
                        </button>
                      ) : (
                        <button
                          onClick={() => handleAddTarget(branch.id)}
                          disabled={saving}
                          className="add-btn"
                        >
                          <Target size={16} /> Set Target
                        </button>
                      )}
                    </div>
                    
                    {targetData && targetData.setBy && (
                      <div className="target-info">
                        <small>Set by: {targetData.setBy}</small>
                        {targetData.editedBy && <small> | Edited by: {targetData.editedBy}</small>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {historyData.length > 0 && (
            <div className="history-section">
              <h2><TrendingUp className="icon" /> Last Month Summary</h2>
              <div className="history-table">
                <table>
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Target</th>
                      <th>Reached</th>
                      <th>Progress</th>
                      <th>Set By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyData.map(item => {
                      const percentage = calculatePercentage(item.reached, item.target);
                      return (
                        <tr key={item.id}>
                          <td>{item.branchName}</td>
                          <td>{item.target}</td>
                          <td>{item.reached}</td>
                          <td>
                            <div className="progress-bar small">
                              <div 
                                className="progress-fill" 
                                style={{ width: `${Math.min(percentage, 100)}%` }}
                              />
                              <span className="percentage">{percentage}%</span>
                            </div>
                          </td>
                          <td>{item.setBy}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default TargetManagement;
