"""Animações dos artigos "Atomicidade" e "Isolamento", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/transacoes.py TransferenciaComFalha LostUpdate
    manim-slides convert TransferenciaComFalha assets/slides/atomicidade/transferencia-com-falha.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
    manim-slides convert LostUpdate assets/slides/isolamento/lost-update.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
AMARELO = "#e0a400"
LARANJA = "#c2410c"
FONTE = "DejaVu Sans"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


def caixa(largura, altura, borda=AZUL, fundo=AZUL_CLARO):
    return Rectangle(width=largura, height=altura, stroke_color=borda, stroke_width=4,
                     fill_color=fundo, fill_opacity=1)


class Conta(VGroup):
    """Uma conta no banco: nome em cima, saldo dentro da caixa."""

    def __init__(self, nome, saldo):
        super().__init__()
        self.caixa = caixa(2.6, 1.2)
        self.nome = texto(nome, 26, AZUL, weight=BOLD).next_to(self.caixa, UP, buff=0.18)
        self.saldo = texto(str(saldo), 38, weight=BOLD).move_to(self.caixa)
        self.add(self.caixa, self.nome, self.saldo)

    def muda(self, saldo, cor=TINTA):
        return Transform(self.saldo, texto(str(saldo), 38, cor, weight=BOLD).move_to(self.caixa))


class Passo(Slide):
    def comeca(self, titulo, legenda):
        self.play(Write(texto(titulo, 34, weight=BOLD).to_edge(UP, buff=0.45)), run_time=0.8)
        self.legenda = texto(legenda, 26).to_edge(DOWN, buff=0.55)

    def troca(self, s, cor=TINTA):
        return Transform(self.legenda, texto(s, 26, cor).to_edge(DOWN, buff=0.55))


class TransferenciaComFalha(Passo):
    def construct(self):
        self.comeca("Ana transfere 100 para Bruno", "Ana tem 500, Bruno tem 200. O total é 700.")
        linhas = ["BEGIN", "saldo da Ana - 100", "saldo do Bruno + 100", "COMMIT"]
        cmds = VGroup(*[VGroup(caixa(4.9, 0.72, CINZA, WHITE), texto(s, 24)) for s in linhas])
        for c in cmds:
            c[1].move_to(c[0])
        cmds.arrange(DOWN, buff=0.2).move_to(LEFT * 3.6 + UP * 0.25)
        ana, bruno = Conta("Ana", 500), Conta("Bruno", 200)
        VGroup(ana, bruno).arrange(RIGHT, buff=0.7).move_to(RIGHT * 3.2 + UP * 0.8)
        total = texto("total: 700", 28, CINZA).next_to(VGroup(ana, bruno), DOWN, buff=0.5)

        def novo_total(v, cor=CINZA):
            return Transform(total, texto(f"total: {v}", 28, cor).move_to(total))

        def acende(i, cor=AMARELO):
            return cmds[i][0].animate.set_stroke(cor).set_fill(AZUL_CLARO)

        def apaga():
            return [c[0].animate.set_stroke(CINZA, opacity=1).set_fill(WHITE, opacity=1) for c in cmds] + \
                   [c[1].animate.set_opacity(1) for c in cmds]

        self.play(FadeIn(cmds), FadeIn(ana), FadeIn(bruno), FadeIn(total), FadeIn(self.legenda))
        self.next_slide()
        self.play(acende(0), self.troca("BEGIN: daqui em diante, tudo é provisório."), run_time=0.7)
        self.next_slide()
        self.play(acende(1), ana.muda(400, LARANJA), novo_total(600, LARANJA),
                  self.troca("Saíram 100 da Ana. Ainda não chegaram no Bruno."), run_time=0.8)
        self.next_slide()

        queda = texto("O servidor caiu!", 34, LARANJA, weight=BOLD).next_to(total, DOWN, buff=0.45)
        self.play(FadeIn(queda, scale=1.3), cmds[2].animate.set_opacity(0.25), cmds[3].animate.set_opacity(0.25),
                  self.troca("O segundo UPDATE e o COMMIT nunca rodaram."), run_time=0.8)
        self.next_slide()
        self.play(self.troca("O banco volta e olha o diário: não há COMMIT desta transação."), run_time=0.7)
        self.next_slide()
        self.play(FadeOut(queda), ana.muda(500), novo_total(700),
                  self.troca("Ele descarta tudo. Ana volta a ter 500 e nenhum dinheiro sumiu."), run_time=0.9)
        self.next_slide()

        self.play(*apaga(), self.troca("Agora a mesma transferência, sem a queda."), run_time=0.7)
        self.next_slide()
        self.play(acende(0), acende(1), ana.muda(400, LARANJA), novo_total(600, LARANJA),
                  self.troca("BEGIN, e saem 100 da Ana."), run_time=0.8)
        self.next_slide()
        self.play(acende(2), bruno.muda(300, LARANJA), novo_total(700),
                  self.troca("Entram 100 no Bruno. O total fecha, mas ainda é provisório."), run_time=0.8)
        self.next_slide()
        self.play(acende(3, AZUL), ana.muda(400), bruno.muda(300),
                  self.troca("COMMIT: as duas mudanças passam a valer juntas."), run_time=0.8)
        self.wait(0.5)


class LostUpdate(Passo):
    def construct(self):
        self.comeca("Dois saques ao mesmo tempo", "Ana tem 500. Dois saques chegam juntos: um de 100 e outro de 50.")
        conta = Conta("saldo no banco", 500).move_to(UP * 1.35)
        t1 = self.lado("Transação 1: saque de 100", LEFT * 4)
        t2 = self.lado("Transação 2: saque de 50", RIGHT * 4)
        self.play(FadeIn(conta), FadeIn(t1), FadeIn(t2), FadeIn(self.legenda))
        self.next_slide()

        m1 = self.escreve(t1, "leu 500")
        self.play(FadeIn(m1, target_position=conta.saldo), self.troca("A transação 1 lê o saldo: 500."), run_time=0.9)
        self.next_slide()
        m2 = self.escreve(t2, "leu 500")
        self.play(FadeIn(m2, target_position=conta.saldo),
                  self.troca("A transação 2 também lê 500. Ninguém gravou nada ainda."), run_time=0.9)
        self.next_slide()
        self.play(Transform(m1, self.escreve(t1, "500 - 100 = 400")),
                  Transform(m2, self.escreve(t2, "500 - 50 = 450")),
                  self.troca("Cada uma faz a conta no programa, com o 500 que leu."), run_time=0.8)
        self.next_slide()
        self.play(conta.muda(400), self.troca("A transação 1 grava 400 e faz COMMIT."),
                  t1[0].animate.set_stroke(AMARELO), run_time=0.8)
        self.next_slide()
        self.play(conta.muda(450, LARANJA), t1[0].animate.set_stroke(AZUL), t2[0].animate.set_stroke(LARANJA),
                  self.troca("A transação 2 grava 450, por cima do 400. O saque de 100 sumiu."), run_time=0.8)
        self.next_slide()

        self.play(conta.muda(500), FadeOut(m1), FadeOut(m2), t2[0].animate.set_stroke(AZUL),
                  self.troca("De novo, agora lendo com SELECT ... FOR UPDATE."), run_time=0.8)
        self.next_slide()
        trava = texto("travada pela transação 1", 22, LARANJA, weight=BOLD).next_to(conta, DOWN, buff=0.18)
        m1 = self.escreve(t1, "leu 500")
        self.play(FadeIn(m1), FadeIn(trava), conta.caixa.animate.set_stroke(LARANJA),
                  self.troca("A transação 1 lê 500 e trava a linha."), run_time=0.8)
        self.next_slide()
        m2 = self.escreve(t2, "esperando...", CINZA)
        self.play(FadeIn(m2), self.troca("A transação 2 tenta ler a mesma linha e precisa esperar."), run_time=0.8)
        self.next_slide()
        self.play(Transform(m1, self.escreve(t1, "500 - 100 = 400")), conta.muda(400), FadeOut(trava),
                  conta.caixa.animate.set_stroke(AZUL),
                  self.troca("A transação 1 grava 400 e faz COMMIT. A trava é liberada."), run_time=0.8)
        self.next_slide()
        self.play(Transform(m2, self.escreve(t2, "leu 400")),
                  self.troca("Só agora a transação 2 lê, e já encontra 400."), run_time=0.8)
        self.next_slide()
        self.play(Transform(m2, self.escreve(t2, "400 - 50 = 350")), conta.muda(350, AZUL),
                  self.troca("Ela grava 350. Os dois saques foram contados."), run_time=0.8)
        self.wait(0.5)

    def lado(self, titulo, pos):
        c = caixa(5.4, 1.9, AZUL, WHITE).move_to(pos * 0.88 + DOWN * 1.35)
        t = texto(titulo, 23, AZUL, weight=BOLD).next_to(c.get_top(), DOWN, buff=0.22)
        return VGroup(c, t)

    def escreve(self, lado, s, cor=TINTA):
        return texto(s, 30, cor, weight=BOLD).move_to(lado[0].get_center() + DOWN * 0.25)
