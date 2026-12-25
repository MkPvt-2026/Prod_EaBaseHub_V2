// ======================================================
// product-guide.js — ข้อมูลสินค้าให้เซลใช้คุยกับลูกค้า (25 ธ.ค. 69)
// เปิด/ปิดให้เซลใช้: EA_PRODUCT_GUIDE_OPEN ใน js/core/roleConfig.js
//
// ✏️ แก้ข้อความ / เพิ่มสินค้า → แก้ที่ PRODUCTS ที่เดียว · หัวข้อที่เว้นว่าง [] จะไม่แสดง
// ======================================================
(function () {
  "use strict";

  const PRODUCTS = [
    {
      name: "สแลน",
      sell: ["หน้ากว้าง", "ความยาว", "น้ำหนัก"],
      talk: ["หน้ากว้าง", "ความยาว", "ความหนาของฟิล์ม", "ความทึบแสง"],
      std: ["หน้ากว้าง", "ความยาว", "ความหนา", "%"],
    },
    {
      name: "ท่อพีอี",
      sell: ["ขนาด", "ความยาว"],
      talk: ["ขนาด", "ความหนาของท่อ", "ความยาว", "ท่อหักงอได้ ไม่แข็งจนเกินไป"],
      std: ["ความยาว", "ขนาด ID"],
    },
    {
      name: "พลาสติกดำเงิน (คลุมดิน)",
      sell: ["ความหนา", "หน้ากว้าง", "น้ำหนัก"], // รอยืนยัน: ต้นฉบับเขียน "ความหนา" ซ้ำ 2 ครั้ง อันหนึ่งอาจเป็น "ความยาว"
      talk: ["ความยาว", "สีของด้านสีเงิน", "หน้ากว้าง", "ความยืดหยุ่นเวลาปู"],
      std: ["ความหนา", "หน้ากว้าง", "ความยาว"],
    },
    {
      name: "ถุงเพาะชำ",
      sell: ["ความกว้าง", "ความยาว", "น้ำหนัก"],
      talk: ["ขนาด ความกว้าง ความยาว", "เนื้อฟิล์มไม่แข็ง", "การซีล", "ปากถุงไม่ติดกัน แกะออกง่าย", "เนื้อวาวมัน"],
      std: ["ขนาด", "ความหนา"],
    },
    {
      name: "พลาสติกโรงเรือน",
      sell: ["หน้ากว้าง", "ความยาว", "UV", "น้ำหนัก", "การันตีอายุการใช้งาน"],
      talk: ["หน้ากว้าง", "ความยาว", "ความหนา"],
      std: ["ความหนา", "หน้ากว้าง", "ความยาว"],
    },
    {
      name: "พลาสติกคลุมเห็ด",
      sell: ["ความหนา", "ความยาว", "หน้ากว้าง", "น้ำหนัก"],
      talk: [],
      std: ["น้ำหนัก", "ความยาว"],
    },
    {
      name: "พลาสติกปูบ่อ",
      sell: ["ความหนา", "หน้ากว้าง", "ความยาว", "น้ำหนัก"],
      talk: ["ความหนา", "หน้ากว้าง", "ความยาว"],
      std: ["ความหนา", "หน้ากว้าง", "ความยาว"],
    },
    {
      name: "ถุงอเนกประสงค์ / ถุงขยะ",
      sell: ["ความเหนียว", "ความยาว", "ความกว้าง", "น้ำหนัก"],
      talk: [],
      std: [],
    },
    {
      name: "เทปน้ำพุ่ง",
      sell: [],
      talk: ["ความหนา", "ขนาด", "รูน้ำที่ออก", "ความยาว"],
      std: ["ความยาว", "ขนาด ID"],
    },
  ];
  // [ช่องใน PRODUCTS, หัวข้อ, ไอคอน]
  const SECTIONS = [
    ["sell", "จุดที่ใช้ขาย", "sell"],
    ["talk", "คุณสมบัติที่ควรคุยกับลูกค้า", "forum"],
    ["std", "มาตรฐานที่ควบคุม", "verified"],
  ];

  const list = document.getElementById("pgList");
  const detail = document.getElementById("pgDetail");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function show(i) {
    const p = PRODUCTS[i];
    [...list.children].forEach((b, n) => (n === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    detail.innerHTML = `<h2>${esc(p.name)}</h2>` + SECTIONS.filter(([k]) => p[k].length).map(([k, title, icon]) => `
      <section class="pg-${k}">
        <h3><span class="material-symbols-outlined" aria-hidden="true">${icon}</span>${title}</h3>
        <ul>${p[k].map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </section>`).join("");
    detail.scrollTop = 0;
  }

  list.innerHTML = PRODUCTS.map((p, i) => `<button type="button" data-i="${i}">${esc(p.name)}</button>`).join("");
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    show(Number(b.dataset.i));
    b.scrollIntoView({ block: "nearest", inline: "center" });
  });
  show(0);

  // ปุ่มกลับ → หน้าแรกของตำแหน่งตัวเอง (เช่น Admin เปิดดูร่าง)
  eaGetMyProfile().then(({ profile }) => { if (profile) document.getElementById("pgBack").href = getDefaultPage(profile.role); }).catch(() => { /* auth.js แจ้งปัญหาการเข้าสู่ระบบเอง */ });
})();
