import React, { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import { TrendingUp, TrendingDown, DollarSign, Activity, IndianRupee, MapPin, UserCheck, CreditCard, PieChart as PieChartIcon, X } from 'lucide-react';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];

const BRANCH_COLORS = {
  'KPHB': '#3b82f6',
  'Chandanagar': '#10b981',
  'Dilshuknagar': '#f59e0b',
  'Nallagandla': '#8b5cf6',
  'Other': '#64748b'
};

const getCanonicalBranch = (b) => {
  if (!b) return 'Other';
  const str = b.toLowerCase();
  if (str.includes('kphb') || str.includes('kukatpally')) return 'KPHB';
  if (str.includes('chnr') || str.includes('chand')) return 'Chandanagar';
  if (str.includes('dsnr') || str.includes('dilshuk') || str.includes('dilsuk')) return 'Dilshuknagar';
  if (str.includes('nallagandla')) return 'Nallagandla';
  return 'Other';
};

const parseAnyDate = (dateVal) => {
  if (!dateVal) return null;
  // Firestore timestamp
  if (dateVal.toDate) return dateVal.toDate();
  if (dateVal.seconds) return new Date(dateVal.seconds * 1000);
  
  if (typeof dateVal === 'string') {
    // Handle DD/MM/YYYY
    if (dateVal.includes('/')) {
      const parts = dateVal.split('/');
      if (parts.length === 3 && parts[2].length === 4) {
        return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      }
    }
    // Handle DD-MM-YYYY
    if (dateVal.includes('-')) {
      const parts = dateVal.split('-');
      if (parts.length === 3 && parts[0].length === 2) {
        return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
      }
    }
  }
  
  const d = new Date(dateVal);
  if (!isNaN(d.getTime())) return d;
  return null;
};

const RevenueAnalysis = () => {
  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [selectedBranchForCompare, setSelectedBranchForCompare] = useState('');
  const [showBranchCompareModal, setShowBranchCompareModal] = useState(false);
  const [selectedDoctorForCompare, setSelectedDoctorForCompare] = useState('');
  const [showDoctorCompareModal, setShowDoctorCompareModal] = useState(false);
  const [selectedSourceForCompare, setSelectedSourceForCompare] = useState('');
  const [showSourceCompareModal, setShowSourceCompareModal] = useState(false);
  const [sourceBranchFilter, setSourceBranchFilter] = useState('all');

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch Paid Patients (Consultation Revenue)
        const pSnap = await getDocs(query(collection(db, 'patients'), where('paymentStatus', '==', 'paid')));
        const pData = [];
        pSnap.forEach(doc => {
          pData.push({ id: doc.id, ...doc.data() });
        });
        setPatients(pData);

        // Fetch Paid Appointments (Online Bookings Revenue)
        const aSnap = await getDocs(query(collection(db, 'appointments'), where('paymentStatus', '==', 'paid')));
        const aData = [];
        aSnap.forEach(doc => {
          aData.push({ id: doc.id, ...doc.data() });
        });
        setAppointments(aData);

        // Fetch Transactions (Medicine / Packages Revenue) - with orderBy
        const { orderBy } = require('firebase/firestore'); // ensure orderBy is available if not imported
        const tSnap = await getDocs(query(collection(db, 'transactions'), orderBy('timestamp', 'desc')));
        const tData = [];
        tSnap.forEach(doc => {
          tData.push({ id: doc.id, ...doc.data() });
        });
        setTransactions(tData);

      } catch (err) {
        console.error("Error fetching analytics data", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const analyticsData = useMemo(() => {
    if (!patients.length && !transactions.length && !appointments.length) return null;

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    const lastMonthYear = currentMonth === 0 ? currentYear - 1 : currentYear;

    let totalRevenue = 0;
    let thisMonthRevenue = 0;
    let lastMonthRevenue = 0;

    const branchMap = {};
    const doctorMap = {};
    const monthMap = {};
    const sourceMap = {};
    const sourceByBranchMap = {};
    const methodMap = {};
    const typeMap = {};
    const recentTx = [];

    const processRecord = (amount, dateStr, branch, doctor, source, method, type, originalObj) => {
      if (!amount || isNaN(amount)) return;
      
      let d = parseAnyDate(dateStr);
      if (!d) return;

      totalRevenue += amount;

      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        thisMonthRevenue += amount;
      } else if (d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear) {
        lastMonthRevenue += amount;
      }

      // Branch wise
      const bName = getCanonicalBranch(branch);
      if (!branchMap[bName]) {
        branchMap[bName] = { name: bName, revenue: 0, thisMonth: 0, lastMonth: 0 };
      }
      branchMap[bName].revenue += amount;
      
      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        branchMap[bName].thisMonth += amount;
      } else if (d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear) {
        branchMap[bName].lastMonth += amount;
      }

      // Doctor wise
      const docName = doctor || 'Other';
      if (!doctorMap[docName]) {
        doctorMap[docName] = { name: docName, revenue: 0, thisMonth: 0, lastMonth: 0 };
      }
      doctorMap[docName].revenue += amount;
      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        doctorMap[docName].thisMonth += amount;
      } else if (d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear) {
        doctorMap[docName].lastMonth += amount;
      }

      // Source wise
      const srcName = source || 'Walk-in';
      if (!sourceMap[srcName]) {
        sourceMap[srcName] = { name: srcName, revenue: 0, thisMonth: 0, lastMonth: 0 };
      }
      sourceMap[srcName].revenue += amount;

      if (!sourceByBranchMap[bName]) sourceByBranchMap[bName] = {};
      if (!sourceByBranchMap[bName][srcName]) {
        sourceByBranchMap[bName][srcName] = { name: srcName, revenue: 0, thisMonth: 0, lastMonth: 0 };
      }
      sourceByBranchMap[bName][srcName].revenue += amount;

      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        sourceMap[srcName].thisMonth += amount;
        sourceByBranchMap[bName][srcName].thisMonth += amount;
      } else if (d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear) {
        sourceMap[srcName].lastMonth += amount;
        sourceByBranchMap[bName][srcName].lastMonth += amount;
      }

      // Method wise
      let modName = (method || 'Unknown').toUpperCase();
      if (modName === 'SPLIT' || modName === 'APP_SPLIT') {
        modName = 'CASH/UPI';
      }
      methodMap[modName] = (methodMap[modName] || 0) + amount;

      // Type wise
      let typName = type || 'Other';
      if (typName.toLowerCase() === 'product_billing') typName = 'Medicine';
      if (typName.toLowerCase() === 'nutrition_plan') typName = 'Nutrition';
      typeMap[typName] = (typeMap[typName] || 0) + amount;

      // Month wise trend
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const mLabel = d.toLocaleString('default', { month: 'short', year: '2-digit' });
      if (!monthMap[mKey]) monthMap[mKey] = { key: mKey, label: mLabel, sortKey: d.getTime(), revenue: 0 };
      monthMap[mKey].revenue += amount;

      // Recent transactions list
      recentTx.push({
        id: originalObj.id,
        patientName: originalObj.fullName || originalObj.patientName || 'Unknown',
        amount,
        date: d,
        branch: bName,
        type: typName,
        method: modName
      });
    };

    // Process Patients
    patients.forEach(p => {
      const amt = Number(p.itemsPaid?.consultation !== undefined ? p.itemsPaid.consultation : (p.paymentAmount || p.amountPaid || p.amount || 0));
      const date = p.paymentCollectedAt || p.appointmentDate || p.createdAt;
      processRecord(amt, date, p.branchName || 'Main Branch', p.doctor, p.source, p.paymentMethod, 'Consultation', p);
    });

    // Process Appointments
    appointments.forEach(a => {
      const amt = Number(a.itemsPaid?.consultation !== undefined ? a.itemsPaid.consultation : (a.paymentAmount || a.amountPaid || a.fee || a.amount || 0));
      const date = a.paymentCollectedAt || a.dateString || a.appointmentDate || a.createdAt;
      processRecord(amt, date, a.branchName || 'Main Branch', a.doctorName || a.doctor, a.source || 'Online', a.paymentMethod, 'Consultation', a);
    });

    // Process Transactions
    transactions.forEach(t => {
      const isCounterSplit = t.paymentId && typeof t.paymentId === 'string' && t.paymentId.includes('SPLIT_COUNTER_');
      
      if (t.type === 'consultation') {
        if (isCounterSplit) {
          // If the patient eventually paid the rest via app, they will be in the patients/appointments array.
          // In that case, the full amount is already counted, so skip this to avoid double counting.
          const isAlreadyPaid = patients.some(p => p.id === t.patientId) || appointments.some(a => a.id === t.patientId);
          if (isAlreadyPaid) return;
        } else {
          return; 
        }
      }
      
      let amt = Number(t.amount || 0);
      let methodToUse = t.method || t.paymentMethod;

      if (t.paymentId && typeof t.paymentId === 'string' && t.paymentId.includes('SPLIT')) {
         methodToUse = 'CASH/UPI';
         // If it's an app_split leg, it only has the collected amount recorded in t.amount.
         // We reconstruct the FULL amount from itemsPaid to show it immediately.
         if (isCounterSplit && t.itemsPaid) {
             const consFee = Number(t.itemsPaid.consultation || 0);
             const medFee = Number(t.itemsPaid.medicine || 0);
             const dietFee = Number(t.itemsPaid.dietPlan || 0);
             let otherFeeTotal = 0;
             if (Array.isArray(t.itemsPaid.otherFees)) {
                 otherFeeTotal = t.itemsPaid.otherFees.reduce((acc, f) => acc + Number(f.amount || 0), 0);
             }
             const totalFee = consFee + medFee + dietFee + otherFeeTotal;
             
             if (totalFee > 0) {
                 amt = totalFee; // Always show the full reconstructed fee
             }
         }
      }

      const date = t.date || t.createdAt || t.timestamp;
      processRecord(amt, date, t.branchName || t.branchId || 'Main Branch', t.doctorName || t.doctorId, t.source, methodToUse, t.type || 'Other', t);
    });

    // Format for charts
    const branchData = Object.values(branchMap).sort((a, b) => b.revenue - a.revenue);
    const doctorData = Object.values(doctorMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
    const sourceData = Object.values(sourceMap).sort((a, b) => b.revenue - a.revenue); // Show all sources
    const methodData = Object.keys(methodMap).map(k => ({ name: k, revenue: methodMap[k] })).sort((a, b) => b.revenue - a.revenue);
    const typeData = Object.keys(typeMap).map(k => ({ name: k, revenue: typeMap[k] })).sort((a, b) => b.revenue - a.revenue);
    
    const trendData = Object.values(monthMap).sort((a, b) => a.sortKey - b.sortKey).slice(-6);
    
    const uniqueTxMap = {};
    recentTx.forEach(tx => {
      const dKey = tx.date.toDateString();
      const pName = (tx.patientName || 'Unknown').trim().toLowerCase();
      const key = `${pName}-${dKey}`;
      
      if (uniqueTxMap[key]) {
        uniqueTxMap[key].amount += tx.amount;
        if (uniqueTxMap[key].method !== tx.method) {
          uniqueTxMap[key].method = 'CASH/UPI';
        }
        if (uniqueTxMap[key].type !== tx.type && !uniqueTxMap[key].type.includes(tx.type)) {
          uniqueTxMap[key].type += `, ${tx.type}`;
        }
        // Use the most recent timestamp for sorting
        if (tx.date > uniqueTxMap[key].date) {
            uniqueTxMap[key].date = tx.date;
        }
      } else {
        uniqueTxMap[key] = { ...tx };
      }
    });
    const dedupedRecentTx = Object.values(uniqueTxMap);
    dedupedRecentTx.sort((a, b) => b.date - a.date);
    const topRecentTx = dedupedRecentTx.slice(0, 10);

    const growthPercent = lastMonthRevenue > 0 
      ? ((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100 
      : (thisMonthRevenue > 0 ? 100 : 0);

    return {
      totalRevenue,
      thisMonthRevenue,
      lastMonthRevenue,
      growthPercent,
      branchData,
      doctorData,
      trendData,
      sourceData,
      sourceByBranchMap,
      methodData,
      typeData,
      topRecentTx
    };
  }, [patients, transactions, appointments]);

  const displaySourceData = useMemo(() => {
    if (!analyticsData) return [];
    if (sourceBranchFilter === 'all') {
      return analyticsData.sourceData;
    }
    const branchSources = analyticsData.sourceByBranchMap[sourceBranchFilter] || {};
    return Object.values(branchSources).sort((a, b) => b.revenue - a.revenue);
  }, [analyticsData, sourceBranchFilter]);

  if (loading) {
    return (
      <div className="fade-in" style={{ padding: '40px', textAlign: 'center' }}>
        <div className="loader" style={{ margin: '0 auto 20px' }}></div>
        <p style={{ color: 'var(--text-muted)' }}>Analyzing revenue data...</p>
      </div>
    );
  }

  if (!analyticsData) {
    return <div style={{ padding: '20px', color: 'var(--text-muted)' }}>No revenue data available for analysis.</div>;
  }

  const { totalRevenue, thisMonthRevenue, lastMonthRevenue, growthPercent, branchData, doctorData, trendData, sourceData, methodData, typeData, topRecentTx } = analyticsData;
  const isPositiveGrowth = growthPercent >= 0;

  return (
    <div className="fade-in" style={{ paddingBottom: '40px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)' }}>Revenue Analysis</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Comprehensive breakdown of clinical and operational revenue</p>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px', marginBottom: '32px' }}>
        <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#3b82f6' }}>
            <IndianRupee size={24} />
          </div>
          <div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600', marginBottom: '4px' }}>Overall Revenue</p>
            <h3 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{totalRevenue.toLocaleString('en-IN')}</h3>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
            <Activity size={24} />
          </div>
          <div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600', marginBottom: '4px' }}>This Month</p>
            <h3 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{thisMonthRevenue.toLocaleString('en-IN')}</h3>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: isPositiveGrowth ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: isPositiveGrowth ? '#10b981' : '#ef4444' }}>
            {isPositiveGrowth ? <TrendingUp size={24} /> : <TrendingDown size={24} />}
          </div>
          <div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: '600', marginBottom: '4px' }}>MoM Growth</p>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
              <h3 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: isPositiveGrowth ? '#10b981' : '#ef4444', margin: 0 }}>
                {isPositiveGrowth ? '+' : ''}{growthPercent.toFixed(1)}%
              </h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>vs ₹{lastMonthRevenue.toLocaleString('en-IN')} last mo</span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '24px', marginBottom: '24px' }}>
        
        {/* Trend Chart */}
        <div className="glass-panel" style={{ padding: '24px', gridColumn: '1 / -1' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={18} color="#3b82f6" /> 6-Month Revenue Trend
          </h3>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <AreaChart data={trendData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-color)" />
                <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `₹${val/1000}k`} />
                <Tooltip 
                  formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorRev)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Branch Wise Revenue */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MapPin size={18} color="#10b981" /> Branch-wise Revenue
            </h3>
            <select
              className="glass-input"
              style={{ padding: '4px 8px', fontSize: '0.85rem', width: 'auto' }}
              value={selectedBranchForCompare || ''}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedBranchForCompare(e.target.value);
                  setShowBranchCompareModal(true);
                }
              }}
            >
              <option value="" disabled>Compare Branches...</option>
              {branchData.map(b => (
                <option key={b.name} value={b.name}>{b.name}</option>
              ))}
            </select>
          </div>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={branchData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="revenue"
                >
                  {branchData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={BRANCH_COLORS[entry.name] || COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  formatter={(value) => `₹${value.toLocaleString('en-IN')}`}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
                <Legend verticalAlign="bottom" height={36} iconType="circle" />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Doctor Wise Revenue */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <UserCheck size={18} color="#8b5cf6" /> Top Doctors Revenue
            </h3>
            <select
              className="glass-input"
              style={{ padding: '4px 8px', fontSize: '0.85rem', width: 'auto' }}
              value={selectedDoctorForCompare || ''}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDoctorForCompare(e.target.value);
                  setShowDoctorCompareModal(true);
                }
              }}
            >
              <option value="" disabled>Compare Doctors...</option>
              {doctorData.map(d => (
                <option key={d.name} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={doctorData} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-color)" />
                <XAxis type="number" stroke="var(--text-muted)" fontSize={12} tickFormatter={(val) => `₹${val/1000}k`} />
                <YAxis dataKey="name" type="category" stroke="var(--text-muted)" fontSize={11} width={100} />
                <Tooltip 
                  formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
                <Bar dataKey="revenue" fill="#8b5cf6" radius={[0, 4, 4, 0]}>
                  {doctorData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue by Type */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PieChartIcon size={18} color="#ec4899" /> Revenue by Service Type
          </h3>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={typeData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="revenue"
                >
                  {typeData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  formatter={(value) => `₹${value.toLocaleString('en-IN')}`}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
                <Legend verticalAlign="bottom" height={36} iconType="circle" />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue by Source */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <UserCheck size={18} color="#06b6d4" /> Top Patient Sources
            </h3>
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                className="glass-input"
                style={{ padding: '4px 8px', fontSize: '0.85rem', width: 'auto' }}
                value={sourceBranchFilter}
                onChange={(e) => setSourceBranchFilter(e.target.value)}
              >
                <option value="all">All Branches</option>
                {analyticsData?.branchData.map(b => (
                  <option key={b.name} value={b.name}>{b.name}</option>
                ))}
              </select>
              <select
                className="glass-input"
                style={{ padding: '4px 8px', fontSize: '0.85rem', width: 'auto' }}
                value={selectedSourceForCompare || ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedSourceForCompare(e.target.value);
                    setShowSourceCompareModal(true);
                  }
                }}
              >
                <option value="" disabled>Compare Sources...</option>
                {displaySourceData.map(s => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <BarChart data={displaySourceData} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-color)" />
                <XAxis type="number" stroke="var(--text-muted)" fontSize={12} tickFormatter={(val) => `₹${val/1000}k`} />
                <YAxis dataKey="name" type="category" stroke="var(--text-muted)" fontSize={11} width={100} />
                <Tooltip 
                  formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
                <Bar dataKey="revenue" fill="#06b6d4" radius={[0, 4, 4, 0]}>
                  {displaySourceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[(index + 3) % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue by Payment Method */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CreditCard size={18} color="#84cc16" /> Payment Methods
          </h3>
          <div style={{ width: '100%', height: 300 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={methodData}
                  cx="50%"
                  cy="50%"
                  innerRadius={0}
                  outerRadius={100}
                  dataKey="revenue"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                >
                  {methodData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[(index + 5) % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  formatter={(value) => `₹${value.toLocaleString('en-IN')}`}
                  contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Transactions Detail */}
        <div className="glass-panel" style={{ padding: '24px', gridColumn: '1 / -1' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={18} color="#f59e0b" /> Detailed Transactions
          </h3>
          <div className="table-container" style={{ border: '1px solid var(--border-color)', borderRadius: '8px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead style={{ backgroundColor: 'var(--bg-dark)', color: 'var(--text-muted)' }}>
                <tr>
                  <th style={{ padding: '12px 16px' }}>Date</th>
                  <th style={{ padding: '12px 16px' }}>Patient</th>
                  <th style={{ padding: '12px 16px' }}>Branch</th>
                  <th style={{ padding: '12px 16px' }}>Service Type</th>
                  <th style={{ padding: '12px 16px' }}>Method</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {topRecentTx.map((tx, idx) => (
                  <tr key={idx} style={{ borderTop: '1px solid var(--border-color)', backgroundColor: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)' }}>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)' }}>{tx.date.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 'bold' }}>{tx.patientName}</td>
                    <td style={{ padding: '12px 16px' }}>{tx.branch}</td>
                    <td style={{ padding: '12px 16px', textTransform: 'capitalize' }}>{tx.type}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span className={`badge ${tx.method === 'CASH' ? 'badge-primary' : tx.method === 'UPI' ? 'badge-secondary' : ''}`} style={{ fontSize: '0.7rem' }}>
                        {tx.method}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 'bold', color: 'var(--primary-color)' }}>
                      ₹{tx.amount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
                {topRecentTx.length === 0 && (
                  <tr>
                    <td colSpan="6" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No recent transactions found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Branch Compare Modal */}
      {showBranchCompareModal && selectedBranchForCompare && (
        <div className="modal-overlay fade-in" style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="glass-panel slide-up" style={{ width: '90%', maxWidth: '600px', padding: '24px', position: 'relative' }}>
            <button 
              onClick={() => { setShowBranchCompareModal(false); setSelectedBranchForCompare(''); }} 
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={24} />
            </button>
            
            <h3 style={{ fontSize: '1.2rem', fontWeight: 'bold', marginBottom: '24px', color: 'var(--text-main)' }}>{selectedBranchForCompare} - MoM Comparison</h3>
            
            {(() => {
               const branchInfo = branchData.find(b => b.name === selectedBranchForCompare);
               if (!branchInfo) return null;
               
               const diff = branchInfo.thisMonth - branchInfo.lastMonth;
               const isInc = diff >= 0;
               
               const chartData = [
                 { name: 'Last Month', revenue: branchInfo.lastMonth },
                 { name: 'This Month', revenue: branchInfo.thisMonth }
               ];

               return (
                 <div>
                   <div style={{ display: 'flex', gap: '24px', marginBottom: '32px', flexWrap: 'wrap' }}>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>This Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{branchInfo.thisMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Last Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{branchInfo.lastMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '150px', borderLeft: '1px solid var(--border-color)', paddingLeft: '24px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Difference</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: isInc ? '#10b981' : '#ef4444', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                         {isInc ? <TrendingUp size={24} /> : <TrendingDown size={24} />}
                         {isInc ? '+' : '-'}₹{Math.abs(diff).toLocaleString('en-IN')}
                       </h4>
                     </div>
                   </div>

                   <div style={{ width: '100%', height: 300, background: 'rgba(0,0,0,0.1)', padding: '16px', borderRadius: '12px' }}>
                     <ResponsiveContainer>
                       <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                         <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-color)" />
                         <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                         <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `₹${val/1000}k`} />
                         <Tooltip 
                           formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                           contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                         />
                         <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={80}>
                           {chartData.map((entry, index) => (
                             <Cell key={`cell-${index}`} fill={index === 0 ? '#64748b' : (BRANCH_COLORS[selectedBranchForCompare] || '#3b82f6')} />
                           ))}
                         </Bar>
                       </BarChart>
                     </ResponsiveContainer>
                   </div>
                 </div>
               );
            })()}
          </div>
        </div>
      )}

      {/* Doctor Compare Modal */}
      {showDoctorCompareModal && selectedDoctorForCompare && (
        <div className="modal-overlay fade-in" style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="glass-panel slide-up" style={{ width: '90%', maxWidth: '600px', padding: '24px', position: 'relative' }}>
            <button 
              onClick={() => { setShowDoctorCompareModal(false); setSelectedDoctorForCompare(''); }} 
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={24} />
            </button>
            
            <h3 style={{ fontSize: '1.2rem', fontWeight: 'bold', marginBottom: '24px', color: 'var(--text-main)' }}>{selectedDoctorForCompare} - MoM Comparison</h3>
            
            {(() => {
               const docInfo = doctorData.find(d => d.name === selectedDoctorForCompare);
               if (!docInfo) return null;
               
               const diff = docInfo.thisMonth - docInfo.lastMonth;
               const isInc = diff >= 0;
               
               const chartData = [
                 { name: 'Last Month', revenue: docInfo.lastMonth },
                 { name: 'This Month', revenue: docInfo.thisMonth }
               ];

               return (
                 <div>
                   <div style={{ display: 'flex', gap: '24px', marginBottom: '32px', flexWrap: 'wrap' }}>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>This Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{docInfo.thisMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Last Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{docInfo.lastMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '150px', borderLeft: '1px solid var(--border-color)', paddingLeft: '24px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Difference</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: isInc ? '#10b981' : '#ef4444', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                         {isInc ? <TrendingUp size={24} /> : <TrendingDown size={24} />}
                         {isInc ? '+' : '-'}₹{Math.abs(diff).toLocaleString('en-IN')}
                       </h4>
                     </div>
                   </div>

                   <div style={{ width: '100%', height: 300, background: 'rgba(0,0,0,0.1)', padding: '16px', borderRadius: '12px' }}>
                     <ResponsiveContainer>
                       <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                         <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-color)" />
                         <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                         <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `₹${val/1000}k`} />
                         <Tooltip 
                           formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                           contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                         />
                         <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={80}>
                           {chartData.map((entry, index) => (
                             <Cell key={`cell-${index}`} fill={index === 0 ? '#64748b' : '#8b5cf6'} />
                           ))}
                         </Bar>
                       </BarChart>
                     </ResponsiveContainer>
                   </div>
                 </div>
               );
            })()}
          </div>
        </div>
      )}

      {/* Source Compare Modal */}
      {showSourceCompareModal && selectedSourceForCompare && (
        <div className="modal-overlay fade-in" style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div className="glass-panel slide-up" style={{ width: '90%', maxWidth: '600px', padding: '24px', position: 'relative' }}>
            <button 
              onClick={() => { setShowSourceCompareModal(false); setSelectedSourceForCompare(''); }} 
              style={{ position: 'absolute', top: '16px', right: '16px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={24} />
            </button>
            
            <h3 style={{ fontSize: '1.2rem', fontWeight: 'bold', marginBottom: '24px', color: 'var(--text-main)' }}>{selectedSourceForCompare} - MoM Comparison</h3>
            
            {(() => {
               const sourceInfo = displaySourceData.find(s => s.name === selectedSourceForCompare);
               if (!sourceInfo) return null;
               
               const diff = sourceInfo.thisMonth - sourceInfo.lastMonth;
               const isInc = diff >= 0;
               
               const chartData = [
                 { name: 'Last Month', revenue: sourceInfo.lastMonth },
                 { name: 'This Month', revenue: sourceInfo.thisMonth }
               ];

               return (
                 <div>
                   <div style={{ display: 'flex', gap: '24px', marginBottom: '32px', flexWrap: 'wrap' }}>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>This Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{sourceInfo.thisMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '120px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Last Month</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-main)', margin: 0 }}>₹{sourceInfo.lastMonth.toLocaleString('en-IN')}</h4>
                     </div>
                     <div style={{ flex: 1, minWidth: '150px', borderLeft: '1px solid var(--border-color)', paddingLeft: '24px' }}>
                       <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 4px 0', fontWeight: 600 }}>Difference</p>
                       <h4 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: isInc ? '#10b981' : '#ef4444', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                         {isInc ? <TrendingUp size={24} /> : <TrendingDown size={24} />}
                         {isInc ? '+' : '-'}₹{Math.abs(diff).toLocaleString('en-IN')}
                       </h4>
                     </div>
                   </div>

                   <div style={{ width: '100%', height: 300, background: 'rgba(0,0,0,0.1)', padding: '16px', borderRadius: '12px' }}>
                     <ResponsiveContainer>
                       <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                         <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-color)" />
                         <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                         <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `₹${val/1000}k`} />
                         <Tooltip 
                           formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Revenue']}
                           contentStyle={{ backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                         />
                         <Bar dataKey="revenue" radius={[6, 6, 0, 0]} maxBarSize={80}>
                           {chartData.map((entry, index) => (
                             <Cell key={`cell-${index}`} fill={index === 0 ? '#64748b' : '#06b6d4'} />
                           ))}
                         </Bar>
                       </BarChart>
                     </ResponsiveContainer>
                   </div>
                 </div>
               );
            })()}
          </div>
        </div>
      )}

    </div>
  );
};

export default RevenueAnalysis;
