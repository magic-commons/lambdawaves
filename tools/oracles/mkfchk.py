# PySCF -> Gaussian-convention .fchk (6D/5D, sp merge, UHF) + reference rho, spin rho, N, dipole, <S^2> on random points
import json, sys, numpy as np
from pyscf import gto, scf, dft
out = sys.argv[1]
rng = np.random.default_rng(3)
G5 = [2, 3, 1, 4, 0]                   # pyscf d order (xy, yz, z2, xz, x2-y2) -> Gaussian 5D (d0, d+1, d-1, d+2, d-2)
G6 = [0, 3, 5, 1, 2, 4]                # pyscf cart (xx,xy,xz,yy,yz,zz) -> Gaussian 6D (XX,YY,ZZ,XY,XZ,YZ)
def fsc(k, t, v): return ('%-40s   %s     %12d' % (k, t, v)) if t == 'I' else ('%-40s   %s     %22.15E' % (k, t, v))
def farr(k, t, vals):
    vals = list(vals); s = ['%-40s   %s   N=%12d' % (k, t, len(vals))]; per = 6 if t == 'I' else 5
    for i in range(0, len(vals), per): s.append(''.join(('%12d' % v) if t == 'I' else ('%16.8E' % v) for v in vals[i:i + per]))
    return s
def write(mol, mf, path, merge_sp):
    uhf = isinstance(mf.mo_coeff, tuple) or (hasattr(mf.mo_coeff, 'ndim') and mf.mo_coeff.ndim == 3)
    ao_loc = mol.ao_loc_nr(); S = mol.intor('int1e_ovlp'); nrm = np.sqrt(np.diag(S))
    shells = []                         # (atom, l, exps, coefs, ao_indices in fchk component order)
    for ib in range(mol.nbas):
        l = mol.bas_angular(ib); ia = mol.bas_atom(ib); ex = mol.bas_exp(ib); cc = mol.bas_ctr_coeff(ib); nc = mol.bas_nctr(ib)
        ncomp = (l + 1) * (l + 2) // 2 if mol.cart else 2 * l + 1
        for ic in range(nc):
            base = ao_loc[ib] + ic * ncomp
            order = list(range(ncomp)) if l < 2 else (G6 if mol.cart else G5)
            shells.append([ia, l, ex, cc[:, ic], [base + o for o in order]])
    if merge_sp:                        # Pople L shells: s then p on one atom with identical exponents -> type -1
        used, merged = set(), []
        for i, a in enumerate(shells):
            if i in used: continue
            j = None
            if a[1] == 0:
                j = next((k for k in range(i + 1, len(shells)) if k not in used and shells[k][0] == a[0] and shells[k][1] == 1 and len(shells[k][2]) == len(a[2]) and np.allclose(shells[k][2], a[2])), None)
            if j is None: merged.append(a)
            else: used.add(j); merged.append([a[0], -1, a[2], a[3], a[4] + shells[j][4], j, shells[j][3]])
        shells = merged
    stype = [(-1 if s[1] == -1 else (s[1] if (s[1] < 2 or mol.cart) else -2)) for s in shells]
    perm = [k for s in shells for k in s[4]]
    def cols(C): return (C[perm, :] * (nrm[perm, None] if mol.cart else 1.0)).T.reshape(-1)
    nb = len(perm); Ca = mf.mo_coeff[0] if uhf else mf.mo_coeff; ea = mf.mo_energy[0] if uhf else mf.mo_energy
    na, nbe = mol.nelec
    L = ['PySCF ' + path, 'SP        %s                                                     %s' % ('UHF' if uhf else 'RHF', mol.basis.upper() if isinstance(mol.basis, str) else 'GEN'),
         fsc('Number of atoms', 'I', mol.natm), fsc('Charge', 'I', mol.charge), fsc('Multiplicity', 'I', mol.spin + 1),
         fsc('Number of electrons', 'I', na + nbe), fsc('Number of alpha electrons', 'I', na), fsc('Number of beta electrons', 'I', nbe),
         fsc('Number of basis functions', 'I', nb), fsc('Number of independent functions', 'I', Ca.shape[1])]
    L += farr('Route', 'C', [0.0, 0.0]) if False else ['%-40s   C   N=%12d' % ('Route', 2), '#P RHF/GEN SP                                     ']
    L += farr('Atomic numbers', 'I', mol.atom_charges()) + farr('Nuclear charges', 'R', mol.atom_charges().astype(float)) + farr('Current cartesian coordinates', 'R', mol.atom_coords().reshape(-1))
    L += farr('Shell types', 'I', stype) + farr('Number of primitives per shell', 'I', [len(s[2]) for s in shells]) + farr('Shell to atom map', 'I', [s[0] + 1 for s in shells])
    L += farr('Primitive exponents', 'R', [e for s in shells for e in s[2]]) + farr('Contraction coefficients', 'R', [c for s in shells for c in s[3]])
    if any(s[1] == -1 for s in shells): L += farr('P(S=P) Contraction coefficients', 'R', [(c if s[1] == -1 else 0.0) for s in shells for c in (s[6] if s[1] == -1 else s[3])])
    L += [fsc('Total Energy', 'R', mf.e_tot)] + farr('Alpha Orbital Energies', 'R', ea) + farr('Alpha MO coefficients', 'R', cols(Ca))
    if uhf: L += farr('Beta Orbital Energies', 'R', mf.mo_energy[1]) + farr('Beta MO coefficients', 'R', cols(mf.mo_coeff[1]))
    open(out + '/' + path, 'w').write('\n'.join(L) + '\n')
    pts = rng.uniform(-4, 4, size=(400, 3)); ao = mol.eval_gto('GTOval', pts); dm = mf.make_rdm1()
    if uhf: rho = np.einsum('pi,ij,pj->p', ao, dm[0] + dm[1], ao); spin = np.einsum('pi,ij,pj->p', ao, dm[0] - dm[1], ao); dmt = dm[0] + dm[1]
    else: rho = np.einsum('pi,ij,pj->p', ao, dm, ao); spin = np.zeros_like(rho); dmt = dm
    ref = {'pts': pts.tolist(), 'rho': rho.tolist(), 'spin': spin.tolist(), 'N': float(np.trace(dmt @ S)), 'dipole': mf.dip_moment(unit='AU', verbose=0).tolist(), 'E': mf.e_tot,
           's2': float(mf.spin_square()[0]) if uhf else 0.0, 'nb': nb}
    json.dump(ref, open(out + '/' + path + '.json', 'w'))
    return path
water = 'O 0 0 0.1173; H 0 0.7572 -0.4692; H 0 -0.7572 -0.4692'
jobs = []
for cart in (True, False):
    m = gto.M(atom=water, basis='6-31g*', cart=cart, verbose=0); f = scf.RHF(m).run()
    jobs.append(write(m, f, 'h2o-631gs-%s.fchk' % ('6d' if cart else '5d'), False))
    jobs.append(write(m, f, 'h2o-631gs-%s-sp.fchk' % ('6d' if cart else '5d'), True))
m = gto.M(atom='O 0 0 0; H 0.3 0.2 0.95', basis='6-31g*', spin=1, cart=False, verbose=0); f = scf.UHF(m).run()
jobs.append(write(m, f, 'oh-uhf-5d.fchk', False))
m = gto.M(atom='N 0 0 0; H 0.94 0 0.33; H -0.47 0.81 0.33; H -0.47 -0.81 0.33', basis='cc-pvdz', cart=False, verbose=0); f = scf.RHF(m).run()
jobs.append(write(m, f, 'nh3-ccpvdz-5d.fchk', False))
print(jobs)
