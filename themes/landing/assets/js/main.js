// Close the mobile menu after a link is tapped.
document.querySelectorAll('.main-nav a').forEach(function (a) {
  a.addEventListener('click', function () { var t = document.getElementById('nav-toggle'); if (t) t.checked = false; });
});
