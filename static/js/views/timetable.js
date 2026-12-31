/* Official College Timetable Grid Controller — Division Tabs, Split/Continuous Slots & Isolation */
const Timetable = {
  selectedDeptId: 1,
  selectedSemId: 1,
  selectedAcadYear: '2026-27',
  activeDivisionFilter: 'ALL', // 'ALL', 'DIV_A', 'DIV_B'
  meta: null,

  async render(readOnly = false) {
    try {
      if (typeof fetchCloudDB === 'function') {
        await fetchCloudDB(true);
      }
      if (!this.meta) {
        this.meta = await API.get('/api/meta');
      }

      const divA = (this.meta.divisions || []).find(d => d.name.includes('-A')) || { id: 1, name: 'SE(ECE)-A' };
      const divB = (this.meta.divisions || []).find(d => d.name.includes('-B')) || { id: 2, name: 'SE(ECE)-B' };

      // Student Division & Batch Isolation Check
      const currentUser = (API.getSessionUser ? API.getSessionUser() : (typeof getSessionUser === 'function' ? getSessionUser() : null));
      const isStudent = (currentUser && currentUser.role === 'STUDENT');
      const db = (API.getLocalDB ? API.getLocalDB() : (typeof getLocalDB === 'function' ? getLocalDB() : { students: [] }));
      const studentProfile = App.currentProfile || (isStudent && currentUser ? db.students.find(s => s.user_id === currentUser.id) : null);

      if (isStudent && studentProfile) {
        if ((studentProfile.division_name && studentProfile.division_name.includes('-B')) || studentProfile.division_id == 2) {
          this.activeDivisionFilter = 'DIV_B';
        } else {
          this.activeDivisionFilter = 'DIV_A';
        }
      } else {
        if (!this.activeDivisionFilter) this.activeDivisionFilter = 'ALL';
      }

      // Fetch timetable entries
      const res = await API.get(`/api/timetable?department_id=${this.selectedDeptId}&semester_id=${this.selectedSemId}&academic_year=${this.selectedAcadYear}`);
      const entries = res.timetable || [];

      // Organize by day, division_id, and time_slot_id
      const grid = {};
      entries.forEach(e => {
        const day = e.day_of_week;
        const divId = e.division_id;
        const slotId = e.time_slot_id;
        if (!grid[day]) grid[day] = {};
        if (!grid[day][divId]) grid[day][divId] = {};
        if (!grid[day][divId][slotId]) grid[day][divId][slotId] = [];
        grid[day][divId][slotId].push(e);
      });

      const days = [
        { code: 'Monday', short: 'Mon' },
        { code: 'Tuesday', short: 'Tue' },
        { code: 'Wednesday', short: 'Wed' },
        { code: 'Thursday', short: 'Thu' },
        { code: 'Friday', short: 'Fri' }
      ];

      const timeSlots = (this.meta.time_slots || []).sort((a,b) => a.display_order - b.display_order);

      // Determine active target divisions based on activeDivisionFilter
      let targetDivisions = [divA, divB];
      if (this.activeDivisionFilter === 'DIV_A') targetDivisions = [divA];
      if (this.activeDivisionFilter === 'DIV_B') targetDivisions = [divB];

      const rowSpanTotal = days.length * targetDivisions.length;

      const timeSlotsHeaderHtml = `
        <th>08.30 TO 09.30</th>
        <th>09.30 TO 10.30</th>
        <th style="width: 45px; background: #dbeafe; color: #1e3a8a;">SHORT BREAK</th>
        <th>10.40 TO 11.40</th>
        <th>11.40 TO 12.40</th>
        <th style="width: 45px; background: #dbeafe; color: #1e3a8a;">LUNCH BREAK</th>
        <th>01.30 TO 03.30</th>
      `;

      // Helper to render card HTML matching official timetable image
      const renderCard = (e) => {
        const batchTag = e.batch_name ? `<span class="tt-batch-tag">${escapeHtml(e.batch_name)}</span> ` : '';
        const isHighlight = (e.subject_code && (e.subject_code.includes('PP') || e.subject_code.includes('TUT'))) ? 'highlight-yellow' : '';
        const roomStr = e.room_no || e.room || '';
        const roomTag = roomStr ? `<div class="tt-meta"><span><i class="fa-solid fa-location-dot" style="font-size: 0.68rem; margin-right: 0.25rem;"></i>${roomStr}</span></div>` : '';
        const teacherStr = e.teacher_name || (e.teacher ? e.teacher.name : '');
        const teacherTag = teacherStr ? `<div class="tt-meta" style="font-size: 0.7rem; color: #475569; margin-top: 0.15rem;"><span><i class="fa-solid fa-chalkboard-user" style="font-size: 0.68rem; margin-right: 0.25rem;"></i>${teacherStr}</span></div>` : '';
        const subjectTitle = e.subject_code || e.subject_name || (e.subject ? e.subject.name : 'FREE');
        
        return `
          <div class="tt-card ${isHighlight} card-${e.activity_type}" onclick="${readOnly ? '' : `Timetable.openEditModal(${e.id}, '${e.day_of_week}', ${e.time_slot_id || 1}, ${e.division_id})`}">
            <div class="tt-subject">
              <span>${batchTag}${subjectTitle}</span>
            </div>
            ${teacherTag}
            ${roomTag}
          </div>
        `;
      };

      // Build HTML rows for each day
      let tableRowsHtml = '';

      days.forEach((dayObj, dayIndex) => {
        const dayCode = dayObj.code;
        const dayShort = dayObj.short;

        targetDivisions.forEach((div, divIdx) => {
          const isFirstDivRow = divIdx === 0;

          // Day Cell
          const dayTd = isFirstDivRow ? `<td rowspan="${targetDivisions.length}" class="day-header-cell">${dayShort}</td>` : '';
          
          // Division Cell
          const divTd = `<td class="div-header-cell">${escapeHtml(div.name)}</td>`;

          // Slot Cells
          const slotTds = timeSlots.map((slot) => {
            if (slot.is_break === 1) {
              if (dayIndex === 0 && divIdx === 0) {
                return `<td rowspan="${rowSpanTotal}" class="cell-break">${escapeHtml(slot.name)}</td>`;
              } else {
                return '';
              }
            }

            const slotEntries = (grid[dayCode] && grid[dayCode][div.id] && grid[dayCode][div.id][slot.id]) || [];

            let filteredEntries = slotEntries;
            if (isStudent && studentProfile) {
              const bId = studentProfile.batch_id;
              const bName = studentProfile.batch_name;
              filteredEntries = slotEntries.filter(e => {
                if (!e.batch_id && !e.batch_name) return true;
                if (e.batch_name === "All Class") return true;
                if (bId && e.batch_id == bId) return true;
                if (bName && e.batch_name === bName) return true;
                return false;
              });
            }

            if (isStudent) {
              if (filteredEntries.length > 0) {
                const cardsHtml = filteredEntries.map(renderCard).join('');
                return `<td style="padding: 0.35rem;">${cardsHtml}</td>`;
              } else {
                return `<td style="padding: 0.35rem; text-align: center; color: var(--text-muted); font-size: 0.75rem; font-weight: 600;">-</td>`;
              }
            }

            // Check if there are split sub-slots (sub_slot 1 and sub_slot 2)
            const subSlot1Entries = filteredEntries.filter(e => e.sub_slot === 1);
            const subSlot2Entries = filteredEntries.filter(e => e.sub_slot === 2);

            if (subSlot1Entries.length > 0 || subSlot2Entries.length > 0) {
              // Render as two split 1-hour sub-columns with vertical dividing border line!
              const col1Cards = subSlot1Entries.map(renderCard).join('') || (readOnly ? '-' : `<button class="btn btn-secondary btn-sm" style="padding: 0.15rem 0.4rem; font-size: 0.68rem; opacity: 0.6;" onclick="Timetable.openAddModal('${dayCode}', ${slot.id}, ${div.id}, 1)">+ Add</button>`);
              const col2Cards = subSlot2Entries.map(renderCard).join('') || (readOnly ? '-' : `<button class="btn btn-secondary btn-sm" style="padding: 0.15rem 0.4rem; font-size: 0.68rem; opacity: 0.6;" onclick="Timetable.openAddModal('${dayCode}', ${slot.id}, ${div.id}, 2)">+ Add</button>`);

              return `
                <td style="padding: 0.3rem;">
                  <div style="display: flex; width: 100%; height: 100%; align-items: stretch;">
                    <div style="flex: 1; border-right: 1.5px solid #cbd5e1; padding-right: 0.35rem; margin-right: 0.35rem; display: flex; flex-direction: column; justify-content: center;">
                      ${col1Cards}
                    </div>
                    <div style="flex: 1; padding-left: 0.15rem; display: flex; flex-direction: column; justify-content: center;">
                      ${col2Cards}
                    </div>
                  </div>
                </td>
              `;
            }

            // Otherwise: Continuous 2-Hour Lecture / Continuous Lab (NO line in between!)
            const cardsHtml = filteredEntries.map(renderCard).join('') || (readOnly ? '<span style="color: var(--text-muted); font-size: 0.72rem;">-</span>' : `
              <button class="btn btn-secondary btn-sm" style="padding: 0.2rem 0.5rem; font-size: 0.7rem; opacity: 0.6;" onclick="Timetable.openAddModal('${dayCode}', ${slot.id}, ${div.id}, 0)">
                + Add
              </button>
            `);

            return `<td>${cardsHtml}</td>`;
          }).join('');

          tableRowsHtml += `<tr>${dayTd}${divTd}${slotTds}</tr>`;
        });
      });

      // Teacher Division Filter Switcher Bar
      const teacherDivTabsHtml = readOnly ? '' : `
        <div style="display: flex; gap: 0.5rem; margin-bottom: 1.25rem; background: #f1f5f9; padding: 0.4rem; border-radius: var(--radius-full); width: fit-content; border: 1px solid var(--border-color);">
          <button class="btn btn-sm ${this.activeDivisionFilter === 'DIV_A' ? 'btn-primary' : 'btn-secondary'}" onclick="Timetable.switchDivisionFilter('DIV_A')">
            <i class="fa-solid fa-pen-to-square"></i> Edit Div A Timetable (${escapeHtml(divA.name)})
          </button>
          <button class="btn btn-sm ${this.activeDivisionFilter === 'DIV_B' ? 'btn-primary' : 'btn-secondary'}" onclick="Timetable.switchDivisionFilter('DIV_B')">
            <i class="fa-solid fa-pen-to-square"></i> Edit Div B Timetable (${escapeHtml(divB.name)})
          </button>
          <button class="btn btn-sm ${this.activeDivisionFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}" onclick="Timetable.switchDivisionFilter('ALL')">
            <i class="fa-solid fa-table-cells"></i> Combined View (Div A & B)
          </button>
        </div>
      `;

      // Active title label
      const activeLabel = this.activeDivisionFilter === 'DIV_A' ? `Division SE(ECE)-A Schedule` :
                         (this.activeDivisionFilter === 'DIV_B' ? `Division SE(ECE)-B Schedule` : `Combined SE(ECE)-A & SE(ECE)-B Schedule`);

      return `
        <div class="dashboard-container">
          <div class="timetable-container">
            <div class="timetable-header-info">
              <div>
                <h2><i class="fa-solid fa-calendar-days" style="color: var(--primary);"></i> Electronics & Computer Engineering — ${activeLabel}</h2>
                <span style="color: var(--text-muted); font-size: 0.85rem;">Academic Year: ${this.selectedAcadYear} | Semester 3 | ${isStudent ? `Student View (${App.currentProfile ? App.currentProfile.division_name : 'Assigned Division'})` : 'Faculty Management Mode'}</span>
              </div>
              <div style="display: flex; gap: 0.75rem; align-items: center;">
                <button class="btn btn-primary btn-sm" onclick="Exporter.printPage()"><i class="fa-solid fa-print"></i> Print Official Timetable</button>
              </div>
            </div>

            ${teacherDivTabsHtml}

            <table class="timetable-grid">
              <thead>
                <tr>
                  <th style="width: 60px;">Day</th>
                  <th style="width: 90px;">Division</th>
                  ${timeSlotsHeaderHtml}
                </tr>
              </thead>
              <tbody>
                ${tableRowsHtml}
              </tbody>
            </table>

            <!-- Course Details, Faculty In-Charge & Laboratory Legend -->
            <div style="margin-top: 2rem; display: grid; grid-template-columns: 2fr 1fr; gap: 1.5rem;">
              <!-- Course In-Charge Table -->
              <div class="glass-panel" style="background: #ffffff; padding: 1.25rem;">
                <h3 style="font-size: 1rem; color: #1e3a8a; margin-bottom: 0.75rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem;">
                  <i class="fa-solid fa-book-open-reader"></i> Course Name, Abbreviation & Course In-Charge
                </h3>
                <div class="table-responsive">
                  <table class="custom-table" style="font-size: 0.82rem;">
                    <thead>
                      <tr style="background: #f1f5f9;">
                        <th>Course Name</th>
                        <th style="width: 70px;">ABBR.</th>
                        <th>Course In-Charge (SE-A & SE-B)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Signals and Systems</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">SS</span></td>
                        <td>Dr. Sagar Shinde (SS)</td>
                      </tr>
                      <tr>
                        <td><strong>Data Structures and Algorithms</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">DSA / DS</span></td>
                        <td>Dr. Dhanashree Kulkarni (DK)</td>
                      </tr>
                      <tr>
                        <td><strong>Semiconductor Devices and Circuits</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">SDC</span></td>
                        <td>Dr. Priyanka Patil (PP)</td>
                      </tr>
                      <tr>
                        <td><strong>Fundamental of Data Science</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">FDS</span></td>
                        <td>Ms. Dhanashree Dixit (DD)</td>
                      </tr>
                      <tr>
                        <td><strong>Principles of Management and Entrepreneurship</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">PME</span></td>
                        <td>Ms. Muktai Surnar (MS)</td>
                      </tr>
                      <tr>
                        <td><strong>Vocational and Skill Enhancement Course - I</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">VSEC</span></td>
                        <td>Mr. Vikas T. / Ms. Sujata Gaikwad (SG) / Ms. Dhanashree Dixit (DD)</td>
                      </tr>
                      <tr>
                        <td><strong>Open Elective Course</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">OEC</span></td>
                        <td>Mr. Vikas Gupta (VG)</td>
                      </tr>
                      <tr>
                        <td><strong>Value Added Course</strong></td>
                        <td><span class="badge" style="background: #dbeafe; color: #1e40af; font-weight: 800;">VEC</span></td>
                        <td>Visiting Faculty (VF)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <!-- Laboratory & Classroom Details -->
              <div class="glass-panel" style="background: #ffffff; padding: 1.25rem;">
                <h3 style="font-size: 1rem; color: #1e3a8a; margin-bottom: 0.75rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem;">
                  <i class="fa-solid fa-flask-vial"></i> Laboratory & Location Details
                </h3>
                <div style="display: flex; flex-direction: column; gap: 0.65rem; font-size: 0.85rem;">
                  <div style="padding: 0.6rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: var(--radius-sm);">
                    <strong style="color: var(--primary);">Innovation & Design Laboratory:</strong><br>
                    <span style="font-weight: 700; color: #0f172a;">ID Lab-104</span>
                  </div>
                  <div style="padding: 0.6rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: var(--radius-sm);">
                    <strong style="color: var(--primary);">Advance Computing Laboratory:</strong><br>
                    <span style="font-weight: 700; color: #0f172a;">AC Lab-112</span>
                  </div>
                  <div style="padding: 0.6rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: var(--radius-sm);">
                    <strong style="color: var(--primary);">Semiconductor & Embedded Systems Lab:</strong><br>
                    <span style="font-weight: 700; color: #0f172a;">SES Lab-108</span>
                  </div>
                  <div style="padding: 0.6rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: var(--radius-sm);">
                    <strong style="color: var(--primary);">Theory Classrooms:</strong><br>
                    <span style="font-weight: 700; color: #0f172a;">Class Room-105 & Class Room-107</span>
                  </div>
                  <div style="padding: 0.6rem; background: #fffbeb; border: 1px solid #fde68a; border-radius: var(--radius-sm); font-size: 0.78rem; color: #92400e;">
                    <i class="fa-solid fa-circle-info"></i> <strong>Note:</strong> Students who opted for PCB will report to Lab No-104 & for Python programming to Lab No-112.
                  </div>
                </div>
              </div>
            </div>

            <!-- Department Signatories -->
            <div style="margin-top: 1.5rem; background: #ffffff; border: 1px solid #e2e8f0; border-radius: var(--radius-md); padding: 1.25rem; display: grid; grid-template-columns: repeat(4, 1fr); text-align: center; gap: 1rem;">
              <div>
                <strong style="color: #0f172a; font-size: 0.9rem; display: block;">Dr. Priyanka Patil</strong>
                <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 700;">DAC</span>
              </div>
              <div>
                <strong style="color: #0f172a; font-size: 0.9rem; display: block;">Dr. Dhanashree Kulkarni</strong>
                <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 700;">HoD (ECE)</span>
              </div>
              <div>
                <strong style="color: #0f172a; font-size: 0.9rem; display: block;">Dr. Sagar Shinde</strong>
                <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 700;">Dean Academics</span>
              </div>
              <div>
                <strong style="color: #0f172a; font-size: 0.9rem; display: block;">Dr. Pramod Patil</strong>
                <span style="font-size: 0.8rem; color: var(--text-muted); font-weight: 700;">Director</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      return `<div class="dashboard-container"><p style="color: var(--accent-rose);">Failed to load timetable: ${escapeHtml(err.message)}</p></div>`;
    }
  },

  async switchDivisionFilter(filterMode) {
    this.activeDivisionFilter = filterMode;
    const viewContainer = document.getElementById('view-container');
    const isStudent = (window.currentUser && window.currentUser.role === 'STUDENT');
    viewContainer.innerHTML = await this.render(isStudent);
  },

  openAddModal(day, slotId, divId, subSlot = 0) {
    this.populateModalDropdowns(divId);
    document.getElementById('tt-entry-id').value = '';
    document.getElementById('tt-day').value = day;
    document.getElementById('tt-slot').value = slotId;
    document.getElementById('tt-activity-type').value = 'THEORY';
    document.getElementById('tt-batch').value = '';
    document.getElementById('tt-room').value = 'Room 105';
    document.getElementById('btn-delete-tt').style.display = 'none';

    document.getElementById('form-timetable-entry').onsubmit = (e) => this.handleSaveEntry(e, divId, subSlot);
    openModal('modal-timetable-edit');
  },

  async openEditModal(entryId, day, slotId, divId) {
    this.populateModalDropdowns(divId);
    try {
      const res = await API.get(`/api/timetable?department_id=${this.selectedDeptId}&semester_id=${this.selectedSemId}&academic_year=${this.selectedAcadYear}`);
      const entry = (res.timetable || []).find(e => String(e.id) === String(entryId));
      if (!entry) return;

      document.getElementById('tt-entry-id').value = entry.id;
      document.getElementById('tt-day').value = entry.day_of_week || day;
      document.getElementById('tt-slot').value = entry.time_slot_id || slotId;
      document.getElementById('tt-activity-type').value = entry.activity_type || 'THEORY';

      // Match Subject ID
      const subjSelect = document.getElementById('tt-subject');
      let foundSubjId = entry.subject_id;
      if (!foundSubjId && (entry.subject_code || entry.subject_name)) {
        const codeOrName = (entry.subject_code || entry.subject_name || '').toUpperCase();
        const matched = (this.meta.subjects || []).find(s => codeOrName.includes(s.code) || codeOrName.includes(s.name.toUpperCase()));
        if (matched) foundSubjId = matched.id;
      }
      subjSelect.value = foundSubjId || '';

      // Match Batch ID
      const batchSelect = document.getElementById('tt-batch');
      let foundBatchId = entry.batch_id;
      if (!foundBatchId && entry.batch_name) {
        const matchedB = (this.meta.batches || []).find(b => b.name === entry.batch_name && b.division_id == divId);
        if (matchedB) foundBatchId = matchedB.id;
      }
      batchSelect.value = foundBatchId || '';

      // Match Teacher ID
      const teacherSelect = document.getElementById('tt-teacher');
      let foundTeacherId = entry.teacher_id;
      if (!foundTeacherId && entry.teacher_name) {
        const matchedT = (this.meta.teachers || []).find(t => entry.teacher_name.toLowerCase().includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(entry.teacher_name.toLowerCase()));
        if (matchedT) foundTeacherId = matchedT.id;
      }
      teacherSelect.value = foundTeacherId || '';

      // Room Input
      document.getElementById('tt-room').value = entry.room_no || entry.room || '';

      const btnDelete = document.getElementById('btn-delete-tt');
      btnDelete.style.display = 'inline-block';
      btnDelete.onclick = () => this.handleDeleteEntry(entry.id);

      document.getElementById('form-timetable-entry').onsubmit = (e) => this.handleSaveEntry(e, divId, entry.sub_slot || 0);
      openModal('modal-timetable-edit');
    } catch (err) {
      Toast.error('Failed to load entry.');
    }
  },

  populateModalDropdowns(divId) {
    if (!this.meta) return;

    document.getElementById('tt-slot').innerHTML = (this.meta.time_slots || []).map(s => 
      `<option value="${s.id}">${s.name || s.label} (${s.start_time}-${s.end_time})</option>`
    ).join('');

    document.getElementById('tt-subject').innerHTML = `<option value="">Select Subject</option>` + (this.meta.subjects || []).map(s => 
      `<option value="${s.id}">${escapeHtml(s.name)} (${s.code})</option>`
    ).join('');

    const divBatches = (this.meta.batches || []).filter(b => b.division_id == divId);
    document.getElementById('tt-batch').innerHTML = `<option value="">All Division (Whole Class)</option>` + divBatches.map(b => 
      `<option value="${b.id}">Batch ${escapeHtml(b.name)}</option>`
    ).join('');

    document.getElementById('tt-teacher').innerHTML = `<option value="">Select Teacher</option>` + (this.meta.teachers || []).map(t => 
      `<option value="${t.id}">${escapeHtml(t.name)}</option>`
    ).join('');
  },

  async handleSaveEntry(e, divId, subSlot = 0) {
    e.preventDefault();
    const subjId = document.getElementById('tt-subject').value;
    const batchId = document.getElementById('tt-batch').value;
    const teacherId = document.getElementById('tt-teacher').value;

    const matchedSubj = (this.meta.subjects || []).find(s => s.id == subjId);
    const matchedBatch = (this.meta.batches || []).find(b => b.id == batchId);
    const matchedTeacher = (this.meta.teachers || []).find(t => t.id == teacherId);
    const roomVal = document.getElementById('tt-room').value.trim();

    const payload = {
      id: document.getElementById('tt-entry-id').value || Date.now(),
      department_id: this.selectedDeptId,
      semester_id: this.selectedSemId,
      division_id: divId,
      academic_year: this.selectedAcadYear,
      day_of_week: document.getElementById('tt-day').value,
      time_slot_id: parseInt(document.getElementById('tt-slot').value) || 1,
      sub_slot: subSlot,
      activity_type: document.getElementById('tt-activity-type').value,
      subject_id: subjId ? parseInt(subjId) : null,
      subject_name: matchedSubj ? matchedSubj.name : '',
      subject_code: matchedSubj ? matchedSubj.code : '',
      batch_id: batchId ? parseInt(batchId) : null,
      batch_name: matchedBatch ? matchedBatch.name : '',
      teacher_id: teacherId ? parseInt(teacherId) : null,
      teacher_name: matchedTeacher ? matchedTeacher.name : '',
      room_no: roomVal,
      room: roomVal
    };

    try {
      const res = await API.post('/api/timetable', payload);
      Toast.success(res.message || 'Timetable entry saved & synced!');
      closeModal('modal-timetable-edit');
      const viewContainer = document.getElementById('view-container');
      viewContainer.innerHTML = await this.render(window.currentUser && window.currentUser.role === 'STUDENT');
    } catch (err) {
      Toast.error(err.message || 'Failed to save timetable entry.');
    }
  },

  async handleDeleteEntry(entryId) {
    if (!confirm('Are you sure you want to delete this entry?')) return;
    try {
      await API.del(`/api/timetable/${entryId}`);
      Toast.success('Entry deleted.');
      closeModal('modal-timetable-edit');
      const viewContainer = document.getElementById('view-container');
      viewContainer.innerHTML = await this.render(window.currentUser && window.currentUser.role === 'STUDENT');
    } catch (err) {
      Toast.error(err.message || 'Failed to delete entry.');
    }
  },

  async openCopyModal() {
    if (!confirm('Copy Division A schedule to Division B?')) return;
    try {
      const divA = (this.meta.divisions || []).find(d => d.name.includes('-A'));
      const divB = (this.meta.divisions || []).find(d => d.name.includes('-B'));
      const res = await API.post('/api/timetable/copy', {
        source_division_id: divA.id,
        target_division_id: divB.id
      });
      Toast.success(res.message);
      const viewContainer = document.getElementById('view-container');
      viewContainer.innerHTML = await this.render(window.currentUser && window.currentUser.role === 'STUDENT');
    } catch (err) {
      Toast.error('Failed to copy timetable.');
    }
  }
};
